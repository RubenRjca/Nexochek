-- Entitlements come from an unexpired trial or a time-bounded active subscription row.
-- Deny paused/expired states and do not trust the profile active flag as a paid pass.
-- Handle nullable legacy expiries without violating the device_trials date constraint.

create or replace function public.nexochek_user_has_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.plan_status <> 'paused'
      and (
        (p.plan_status = 'trial' and p.trial_expires_at > now())
        or exists (
          select 1
          from public.user_subscriptions s
          where s.user_id = auth.uid()
            and s.status = 'active'
            and s.starts_at <= now()
            and (s.ends_at is null or s.ends_at > now())
        )
      )
  );
$$;
revoke all on function public.nexochek_user_has_access() from public, anon;
grant execute on function public.nexochek_user_has_access() to authenticated;

create or replace function public.nexochek_claim_device_trial(p_device_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_profile public.profiles%rowtype;
  v_device public.device_trials%rowtype;
  v_started_at timestamptz;
  v_expires_at timestamptz;
  v_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if p_device_id is null then
    raise exception 'Installation id is required' using errcode = '22023';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_user_id
  for update;
  if not found then
    raise exception 'Profile is not ready' using errcode = 'P0002';
  end if;

  if v_profile.plan_status = 'paused' then
    return jsonb_build_object('status', 'expired', 'started_at', v_profile.trial_started_at, 'expires_at', v_profile.trial_expires_at);
  end if;

  select s.ends_at into v_expires_at
  from public.user_subscriptions s
  where s.user_id = v_user_id
    and s.status = 'active'
    and s.starts_at <= v_now
    and (s.ends_at is null or s.ends_at > v_now)
  order by s.ends_at desc nulls first
  limit 1;
  if found then
    update public.profiles set plan_status = 'active' where id = v_user_id;
    return jsonb_build_object('status', 'paid', 'started_at', v_profile.trial_started_at, 'expires_at', v_expires_at);
  end if;

  -- A profile's denormalized active flag is not a paid entitlement by itself.
  if v_profile.plan_status = 'active' then
    update public.profiles set plan_status = 'expired' where id = v_user_id;
    return jsonb_build_object('status', 'expired', 'started_at', v_profile.trial_started_at, 'expires_at', v_profile.trial_expires_at);
  end if;

  if v_profile.plan_status = 'expired' then
    return jsonb_build_object('status', 'expired', 'started_at', v_profile.trial_started_at, 'expires_at', v_profile.trial_expires_at);
  end if;

  -- Una cuenta conserva un único periodo incluso si borra el almacenamiento local.
  if v_profile.trial_started_at is not null then
    v_started_at := v_profile.trial_started_at;
    v_expires_at := v_profile.trial_expires_at;
    if v_expires_at is not null and v_expires_at > v_now then
      v_status := 'active';
      update public.profiles set plan_status = 'trial' where id = v_user_id;
    else
      v_status := 'expired';
      update public.profiles set plan_status = 'expired' where id = v_user_id;
    end if;

    -- Vincula nuevas instalaciones al mismo periodo sin conceder días adicionales.
    insert into public.device_trials (device_id, user_id, first_seen_at, trial_started_at, trial_expires_at)
    values (p_device_id, v_user_id, v_now, v_started_at, coalesce(v_expires_at, v_now + interval '1 microsecond'))
    on conflict (device_id) do nothing;

    return jsonb_build_object('status', v_status, 'started_at', v_started_at, 'expires_at', v_expires_at);
  end if;

  -- Solo cuentas con estado trial nuevo llegan al primer reclamo.
  select * into v_device
  from public.device_trials
  where device_id = p_device_id
  for update;
  if found then
    if v_device.user_id = v_user_id then
      v_started_at := v_device.trial_started_at;
      v_expires_at := v_device.trial_expires_at;
      v_status := case when v_expires_at > v_now then 'active' else 'expired' end;
      update public.profiles
      set plan_status = v_status, trial_started_at = v_started_at, trial_expires_at = v_expires_at
      where id = v_user_id;
      return jsonb_build_object('status', v_status, 'started_at', v_started_at, 'expires_at', v_expires_at);
    end if;

    update public.profiles set plan_status = 'expired' where id = v_user_id;
    return jsonb_build_object('status', 'used', 'started_at', null, 'expires_at', null);
  end if;

  v_started_at := v_now;
  v_expires_at := v_now + interval '30 days';
  insert into public.device_trials (device_id, user_id, first_seen_at, trial_started_at, trial_expires_at)
  values (p_device_id, v_user_id, v_now, v_started_at, v_expires_at)
  on conflict (device_id) do nothing;

  if not found then
    -- Another account may have claimed the same installation concurrently.
    select * into v_device from public.device_trials where device_id = p_device_id;
    if v_device.user_id = v_user_id then
      v_started_at := v_device.trial_started_at;
      v_expires_at := v_device.trial_expires_at;
      v_status := case when v_expires_at > v_now then 'active' else 'expired' end;
      update public.profiles
      set plan_status = v_status, trial_started_at = v_started_at, trial_expires_at = v_expires_at
      where id = v_user_id;
      return jsonb_build_object('status', v_status, 'started_at', v_started_at, 'expires_at', v_expires_at);
    end if;
    update public.profiles set plan_status = 'expired' where id = v_user_id;
    return jsonb_build_object('status', 'used', 'started_at', null, 'expires_at', null);
  end if;

  update public.profiles
  set plan_status = 'trial', trial_started_at = v_started_at, trial_expires_at = v_expires_at
  where id = v_user_id;
  return jsonb_build_object('status', 'active', 'started_at', v_started_at, 'expires_at', v_expires_at);
end;
$$;
revoke all on function public.nexochek_claim_device_trial(uuid) from public, anon;
grant execute on function public.nexochek_claim_device_trial(uuid) to authenticated;
