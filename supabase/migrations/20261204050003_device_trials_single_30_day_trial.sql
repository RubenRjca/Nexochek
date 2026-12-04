-- Nexochek · prueba de 30 días por instalación y control de acceso por suscripción.
-- device_id es un UUID aleatorio first-party guardado por el navegador, no una huella de hardware.

alter table public.profiles
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_expires_at timestamptz;

create table if not exists public.device_trials (
  device_id uuid primary key,
  user_id uuid references auth.users (id) on delete set null,
  first_seen_at timestamptz not null default now(),
  trial_started_at timestamptz not null,
  trial_expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint device_trials_dates_valid check (trial_expires_at > trial_started_at)
);

create index if not exists device_trials_user_idx on public.device_trials (user_id, trial_started_at desc);
comment on table public.device_trials is 'Un ID aleatorio de instalación por navegador/PWA; no recopila una huella de hardware ni ubicación.';

alter table public.device_trials enable row level security;
revoke all on table public.device_trials from anon, authenticated;
grant select on table public.device_trials to authenticated;
drop policy if exists device_trials_select_own on public.device_trials;
create policy device_trials_select_own on public.device_trials
  for select to authenticated
  using (auth.uid() = user_id);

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

-- Limit direct reads/writes of private product data to a live trial or active paid pass.
drop policy if exists settings_select_own on public.user_settings;
create policy settings_select_own on public.user_settings for select to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists settings_insert_own on public.user_settings;
create policy settings_insert_own on public.user_settings for insert to authenticated
  with check (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists settings_update_own on public.user_settings;
create policy settings_update_own on public.user_settings for update to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access())
  with check (auth.uid() = user_id and public.nexochek_user_has_access());

drop policy if exists platforms_select_own on public.user_platforms;
create policy platforms_select_own on public.user_platforms for select to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists platforms_insert_own on public.user_platforms;
create policy platforms_insert_own on public.user_platforms for insert to authenticated
  with check (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists platforms_update_own on public.user_platforms;
create policy platforms_update_own on public.user_platforms for update to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access())
  with check (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists platforms_delete_own on public.user_platforms;
create policy platforms_delete_own on public.user_platforms for delete to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access());

drop policy if exists movements_select_own on public.movements;
create policy movements_select_own on public.movements for select to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access());
-- Movement writes remain RPC-only. The trigger below also checks entitlement from SECURITY DEFINER RPCs.

drop policy if exists goals_select_own on public.goals;
create policy goals_select_own on public.goals for select to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists goals_insert_own on public.goals;
create policy goals_insert_own on public.goals for insert to authenticated
  with check (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists goals_update_own on public.goals;
create policy goals_update_own on public.goals for update to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access())
  with check (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists goals_delete_own on public.goals;
create policy goals_delete_own on public.goals for delete to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access());

drop policy if exists reminders_select_own on public.vehicle_reminders;
create policy reminders_select_own on public.vehicle_reminders for select to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists reminders_insert_own on public.vehicle_reminders;
create policy reminders_insert_own on public.vehicle_reminders for insert to authenticated
  with check (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists reminders_update_own on public.vehicle_reminders;
create policy reminders_update_own on public.vehicle_reminders for update to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access())
  with check (auth.uid() = user_id and public.nexochek_user_has_access());
drop policy if exists reminders_delete_own on public.vehicle_reminders;
create policy reminders_delete_own on public.vehicle_reminders for delete to authenticated
  using (auth.uid() = user_id and public.nexochek_user_has_access());

create or replace function public.nexochek_enforce_movement_entitlement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if tg_op = 'DELETE' then
    v_owner := old.user_id;
  else
    v_owner := new.user_id;
  end if;
  -- Explicitly privileged backend operations may run without a user JWT.
  if auth.uid() is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if v_owner <> auth.uid() or not public.nexochek_user_has_access() then
    raise exception 'An active trial or paid pass is required' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function public.nexochek_enforce_movement_entitlement() from public, anon, authenticated;
drop trigger if exists movements_enforce_entitlement on public.movements;
create trigger movements_enforce_entitlement
  before insert or update or delete on public.movements
  for each row execute function public.nexochek_enforce_movement_entitlement();
