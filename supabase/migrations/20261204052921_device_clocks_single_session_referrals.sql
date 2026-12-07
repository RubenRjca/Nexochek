-- Nexochek · reloj de prueba compartido por instalación, sesión única y referidos con actividad.
-- Los UUIDs de instalación son first-party; no equivalen a attestation de hardware.

alter table public.profiles
  add column if not exists trial_device_id uuid references public.device_trials(device_id) on delete set null,
  add column if not exists referral_bonus_days integer not null default 0
    check (referral_bonus_days between 0 and 36500);

-- An installation may be associated with multiple accounts. Its first 30-day clock
-- remains in device_trials; account trial dates are separately retained in profiles.
create table if not exists public.device_account_links (
  device_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (device_id, user_id)
);
create index if not exists device_account_links_user_idx
  on public.device_account_links(user_id, linked_at desc);
create index if not exists device_account_links_device_idx
  on public.device_account_links(device_id, linked_at desc);
comment on table public.device_account_links is
  'Relación first-party instalación/cuenta para compartir el reloj de prueba y bloquear autorreferidos en la misma instalación.';
insert into public.device_account_links(device_id, user_id)
select d.device_id, d.user_id
from public.device_trials d
where d.user_id is not null
on conflict (device_id, user_id) do nothing;

-- This row identifies the only Supabase auth session that may use Nexochek data.
-- The original Auth JWT remains valid until its normal expiry, but RLS/RPC checks
-- deny it immediately after a newer session takes ownership.
create table if not exists public.user_active_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  session_created_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.user_active_sessions enable row level security;
revoke all on table public.user_active_sessions from public, anon, authenticated;

alter table public.device_account_links enable row level security;
revoke all on table public.device_account_links from public, anon, authenticated;

-- A server timestamp for each newly inserted, validated movement. Updating a row
-- later cannot manufacture activity on additional days for referral qualification.
create table if not exists public.referral_activity (
  movement_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(16,2) not null check (amount > 0),
  recorded_at timestamptz not null default clock_timestamp()
);
create index if not exists referral_activity_user_recorded_idx
  on public.referral_activity(user_id, recorded_at desc);
alter table public.referral_activity enable row level security;
revoke all on table public.referral_activity from public, anon, authenticated;
comment on table public.referral_activity is
  'Actividad validada registrada con hora de servidor; no accesible ni editable desde el cliente.';

-- device_trials contains private account associations, so clients no longer query it directly.
revoke all on table public.device_trials from public, anon, authenticated;
drop policy if exists device_trials_select_own on public.device_trials;

create or replace function public.nexochek_is_active_session()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_session_id uuid;
begin
  if v_user_id is null then return false; end if;
  begin
    v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when invalid_text_representation then
    return false;
  end;
  if v_session_id is null then return false; end if;
  return exists (
    select 1 from public.user_active_sessions s
    where s.user_id = v_user_id and s.session_id = v_session_id
  );
end;
$$;
revoke all on function public.nexochek_is_active_session() from public, anon;
grant execute on function public.nexochek_is_active_session() to authenticated;

create or replace function public.nexochek_register_active_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_session_id uuid;
  v_session_created_at timestamptz;
  v_latest_session_id uuid;
  v_previous_session_id uuid;
  v_current_session_id uuid;
  v_deleted_sessions integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  begin
    v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when invalid_text_representation then
    raise exception 'A valid Supabase session id is required' using errcode = '22023';
  end;
  if v_session_id is null then
    raise exception 'Supabase did not provide a session id; sign in again' using errcode = '28000';
  end if;

  select s.created_at into v_session_created_at
  from auth.sessions s
  where s.id = v_session_id and s.user_id = v_user_id;
  if not found then
    raise exception 'The Supabase session is no longer active' using errcode = '42501';
  end if;

  select s.id into v_latest_session_id
  from auth.sessions s
  where s.user_id = v_user_id
  order by s.created_at desc, s.id::text desc
  limit 1;
  if v_latest_session_id is distinct from v_session_id then
    return jsonb_build_object('active', false, 'replaced', false);
  end if;

  select s.session_id into v_previous_session_id
  from public.user_active_sessions s
  where s.user_id = v_user_id
  for update;

  insert into public.user_active_sessions(user_id, session_id, session_created_at, updated_at)
  values (v_user_id, v_session_id, v_session_created_at, clock_timestamp())
  on conflict (user_id) do update
    set session_id = excluded.session_id,
        session_created_at = excluded.session_created_at,
        updated_at = clock_timestamp()
    where excluded.session_id = public.user_active_sessions.session_id
       or excluded.session_created_at > public.user_active_sessions.session_created_at
       or (
         excluded.session_created_at = public.user_active_sessions.session_created_at
         and excluded.session_id::text > public.user_active_sessions.session_id::text
       )
       or not exists (
         select 1 from auth.sessions existing_session
         where existing_session.id = public.user_active_sessions.session_id
           and existing_session.user_id = v_user_id
       );

  select s.session_id into v_current_session_id
  from public.user_active_sessions s
  where s.user_id = v_user_id;

  if v_current_session_id is distinct from v_session_id then
    return jsonb_build_object('active', false, 'replaced', false);
  end if;

  -- Revoke older refresh sessions as well. Existing JWTs are denied immediately by
  -- nexochek_is_active_session()/RLS even if their access token has not expired yet.
  delete from auth.sessions old_session
  where old_session.user_id = v_user_id
    and old_session.id <> v_session_id
    and (
      old_session.created_at < v_session_created_at
      or (old_session.created_at = v_session_created_at
          and old_session.id::text < v_session_id::text)
    );
  get diagnostics v_deleted_sessions = row_count;

  return jsonb_build_object(
    'active', true,
    'replaced', (v_previous_session_id is not null and v_previous_session_id <> v_session_id)
      or v_deleted_sessions > 0
  );
end;
$$;
revoke all on function public.nexochek_register_active_session() from public, anon;
grant execute on function public.nexochek_register_active_session() to authenticated;

create or replace function public.nexochek_unregister_active_session()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_session_id uuid;
begin
  if v_user_id is null then return false; end if;
  begin
    v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when invalid_text_representation then
    return false;
  end;
  if v_session_id is null then return false; end if;

  delete from public.user_active_sessions s
  where s.user_id = v_user_id and s.session_id = v_session_id;
  return found;
end;
$$;
revoke all on function public.nexochek_unregister_active_session() from public, anon;
grant execute on function public.nexochek_unregister_active_session() to authenticated;

create or replace function public.nexochek_user_has_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and public.nexochek_is_active_session()
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.plan_status <> 'paused'
        and (
          (p.plan_status = 'trial'
            and p.trial_expires_at + make_interval(days => p.referral_bonus_days) > now())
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
  v_started_at timestamptz;
  v_expires_at timestamptz;
  v_effective_expires_at timestamptz;
  v_subscription_expires_at timestamptz;
  v_status text;
  v_started_elsewhere boolean := false;
  v_device_was_known boolean := false;
  v_device_owner uuid;
  v_user_ids uuid[];
  v_device_ids uuid[];
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if p_device_id is null then
    raise exception 'Installation id is required' using errcode = '22023';
  end if;
  if not public.nexochek_is_active_session() then
    raise exception 'This account session was replaced on another device' using errcode = '42501';
  end if;

  -- Serialize trial claims so joining two existing account/device groups cannot
  -- leave a later clock behind in another device from the same linked component.
  perform pg_advisory_xact_lock(hashtextextended('nexochek:shared-device-trial:v1', 0));
  insert into public.device_account_links(device_id, user_id)
  values (p_device_id, v_user_id)
  on conflict (device_id, user_id) do nothing;

  select * into v_profile
  from public.profiles
  where id = v_user_id
  for update;
  if not found then
    raise exception 'Profile is not ready' using errcode = 'P0002';
  end if;

  if v_profile.plan_status = 'paused' then
    return jsonb_build_object('status', 'expired', 'started_at', v_profile.trial_started_at,
      'expires_at', v_profile.trial_expires_at, 'started_elsewhere', false);
  end if;

  select s.ends_at into v_subscription_expires_at
  from public.user_subscriptions s
  where s.user_id = v_user_id
    and s.status = 'active'
    and s.starts_at <= v_now
    and (s.ends_at is null or s.ends_at > v_now)
  order by s.ends_at desc nulls first
  limit 1;
  if found then
    update public.profiles set plan_status = 'active' where id = v_user_id;
    return jsonb_build_object('status', 'paid', 'started_at', v_profile.trial_started_at,
      'expires_at', v_subscription_expires_at, 'started_elsewhere', false);
  end if;

  -- A denormalized active flag is not, on its own, a paid entitlement or a free trial.
  if v_profile.plan_status = 'active' then
    update public.profiles set plan_status = 'expired' where id = v_user_id;
    return jsonb_build_object('status', 'expired', 'started_at', v_profile.trial_started_at,
      'expires_at', v_profile.trial_expires_at, 'started_elsewhere', false);
  end if;

  -- Resolve the complete connected component of accounts and installations. Every
  -- linked account and browser/PWA keeps the earliest server-recorded trial clock.
  with recursive component(user_id, device_id) as (
    select l.user_id, l.device_id
    from public.device_account_links l
    where l.user_id = v_user_id
    union
    select l.user_id, l.device_id
    from public.device_account_links l
    join component c on l.user_id = c.user_id or l.device_id = c.device_id
  )
  select array_agg(distinct c.user_id), array_agg(distinct c.device_id)
  into v_user_ids, v_device_ids
  from component c;

  if v_user_ids is null or cardinality(v_user_ids) = 0 then
    v_user_ids := array[v_user_id];
  end if;
  if v_device_ids is null or cardinality(v_device_ids) = 0 then
    v_device_ids := array[p_device_id];
  end if;

  perform p.id
  from public.profiles p
  where p.id = any(v_user_ids)
  order by p.id
  for update;
  perform d.device_id
  from public.device_trials d
  where d.device_id = any(v_device_ids)
  order by d.device_id
  for update;

  select d.user_id into v_device_owner
  from public.device_trials d
  where d.device_id = p_device_id;
  v_device_was_known := found;

  select clocks.started_at, min(clocks.expires_at)
  into v_started_at, v_expires_at
  from (
    select p.trial_started_at as started_at,
           coalesce(p.trial_expires_at, p.trial_started_at + interval '30 days') as expires_at
    from public.profiles p
    where p.id = any(v_user_ids) and p.trial_started_at is not null
    union all
    select d.trial_started_at, d.trial_expires_at
    from public.device_trials d
    where d.device_id = any(v_device_ids)
  ) clocks
  group by clocks.started_at
  order by clocks.started_at asc
  limit 1;

  if v_started_at is null then
    -- An account already marked expired without a recorded clock was previously
    -- denied a trial. Do not create a new one unless a linked installation has one.
    if v_profile.plan_status = 'expired' then
      return jsonb_build_object('status', 'expired', 'started_at', null,
        'expires_at', null, 'started_elsewhere', false);
    end if;
    v_started_at := v_now;
    v_expires_at := v_now + interval '30 days';
  end if;

  insert into public.device_trials(device_id, user_id, first_seen_at, trial_started_at, trial_expires_at)
  select linked.device_id, v_user_id, v_now, v_started_at, v_expires_at
  from unnest(v_device_ids) as linked(device_id)
  on conflict (device_id) do nothing;

  -- Propagate the earliest clock through every installation/account in the group.
  update public.device_trials d
  set trial_started_at = v_started_at,
      trial_expires_at = v_expires_at,
      user_id = coalesce(d.user_id, v_user_id)
  where d.device_id = any(v_device_ids);
  update public.profiles p
  set trial_started_at = v_started_at,
      trial_expires_at = v_expires_at,
      trial_device_id = coalesce(
        p.trial_device_id,
        (select l.device_id from public.device_account_links l
         where l.user_id = p.id order by l.linked_at, l.device_id limit 1)
      ),
      plan_status = case
        when p.plan_status in ('trial', 'expired') then
          case when v_expires_at + make_interval(days => p.referral_bonus_days) > v_now
            then 'trial' else 'expired' end
        when p.plan_status = 'active' and not exists (
          select 1 from public.user_subscriptions s
          where s.user_id = p.id and s.status = 'active' and s.starts_at <= v_now
            and (s.ends_at is null or s.ends_at > v_now)
        ) then 'expired'
        else p.plan_status
      end
  where p.id = any(v_user_ids);

  v_started_elsewhere :=
    (v_profile.trial_device_id is not null and v_profile.trial_device_id <> p_device_id)
    or (v_device_owner is not null and v_device_owner <> v_user_id)
    or (v_device_was_known and v_device_owner is null)
    or exists (
      select 1 from public.device_account_links l
      where l.user_id = v_user_id and l.device_id <> p_device_id
    )
    or exists (
      select 1 from public.device_account_links l
      where l.device_id = p_device_id and l.user_id <> v_user_id
    );
  v_effective_expires_at := v_expires_at + make_interval(days => v_profile.referral_bonus_days);
  v_status := case when v_effective_expires_at > v_now then 'active' else 'expired' end;

  return jsonb_build_object('status', v_status, 'started_at', v_started_at,
    'expires_at', v_effective_expires_at, 'started_elsewhere', v_started_elsewhere);
end;
$$;
revoke all on function public.nexochek_claim_device_trial(uuid) from public, anon;
grant execute on function public.nexochek_claim_device_trial(uuid) to authenticated;

-- Session enforcement now applies to every private data table and RPC-backed movement write.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated
  using (auth.uid() = id and public.nexochek_is_active_session());
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (auth.uid() = id and public.nexochek_is_active_session())
  with check (auth.uid() = id and public.nexochek_is_active_session());

drop policy if exists "subscriptions_select_own" on public.user_subscriptions;
create policy "subscriptions_select_own" on public.user_subscriptions for select to authenticated
  using (auth.uid() = user_id and public.nexochek_is_active_session());
drop policy if exists "referral_codes_select_own" on public.referral_codes;
create policy "referral_codes_select_own" on public.referral_codes for select to authenticated
  using (auth.uid() = owner_id and public.nexochek_is_active_session());
drop policy if exists "referrals_select_participant" on public.referrals;
create policy "referrals_select_participant" on public.referrals for select to authenticated
  using ((auth.uid() = referrer_id or auth.uid() = referred_user_id) and public.nexochek_is_active_session());

-- Only the newest Supabase Auth session can own the app. Revoked sessions fail closed.
create or replace function public.nexochek_qualify_referral(p_referred_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referral public.referrals%rowtype;
  v_shared_device boolean;
  v_activity_count bigint;
  v_income_count bigint;
  v_activity_days bigint;
  v_income_total numeric;
  v_first_activity timestamptz;
  v_last_activity timestamptz;
  v_subscription_id uuid;
  v_subscription_expires_at timestamptz;
  v_new_bonus_days integer;
begin
  if p_referred_user_id is null then return; end if;
  for v_referral in
    select * from public.referrals r
    where r.referred_user_id = p_referred_user_id and r.status = 'pending'
    for update
  loop
    select exists (
      select 1
      from public.device_account_links referred
      join public.device_account_links referrer using (device_id)
      where referred.user_id = p_referred_user_id
        and referrer.user_id = v_referral.referrer_id
    ) into v_shared_device;

    if v_shared_device then
      update public.referrals
      set status = 'cancelled', qualified_at = null, rewarded_at = null
      where id = v_referral.id and status = 'pending';
      continue;
    end if;

    select count(*),
           count(*) filter (where a.kind = 'income' and a.amount >= 1),
           count(distinct (a.recorded_at at time zone 'UTC')::date),
           coalesce(sum(a.amount) filter (where a.kind = 'income' and a.amount >= 1), 0),
           min(a.recorded_at), max(a.recorded_at)
    into v_activity_count, v_income_count, v_activity_days, v_income_total,
         v_first_activity, v_last_activity
    from public.referral_activity a
    join public.movements m
      on m.id = a.movement_id
      and m.user_id = a.user_id
      and m.kind = a.kind
      and m.amount = a.amount
    where a.user_id = p_referred_user_id
      and a.recorded_at >= v_referral.created_at
      and a.amount >= 1;

    -- Threshold is server-defined: five new movements (>= 1 local currency unit each),
    -- three qualifying income entries totaling >= 5 units, across three UTC dates and
    -- at least 48 hours. Historical timestamps supplied by the client do not count.
    if v_activity_count < 5 or v_income_count < 3 or v_income_total < 5
       or v_activity_days < 3 or v_first_activity is null
       or v_last_activity - v_first_activity < interval '48 hours' then
      continue;
    end if;

    select s.id, s.ends_at into v_subscription_id, v_subscription_expires_at
    from public.user_subscriptions s
    where s.user_id = v_referral.referrer_id
      and s.status = 'active'
      and s.starts_at <= clock_timestamp()
      and (s.ends_at is null or s.ends_at > clock_timestamp())
    order by s.ends_at desc nulls first
    limit 1
    for update;

    if found and v_subscription_expires_at is not null then
      update public.user_subscriptions
      set ends_at = ends_at + make_interval(days => v_referral.bonus_days)
      where id = v_subscription_id;
    else
      -- Keep the reward on the account, including for an indefinite pass; unused days
      -- remain available if a finite pass/trial is activated later.
      select coalesce(p.referral_bonus_days, 0) + v_referral.bonus_days into v_new_bonus_days
      from public.profiles p where p.id = v_referral.referrer_id for update;
      v_new_bonus_days := least(coalesce(v_new_bonus_days, v_referral.bonus_days), 36500);
      update public.profiles p
      set referral_bonus_days = v_new_bonus_days,
          plan_status = case
            when p.plan_status = 'expired'
              and p.trial_started_at is not null
              and p.trial_expires_at + make_interval(days => v_new_bonus_days) > clock_timestamp()
            then 'trial'
            else p.plan_status
          end
      where p.id = v_referral.referrer_id;
    end if;

    update public.referrals
    set status = 'rewarded', qualified_at = clock_timestamp(), rewarded_at = clock_timestamp()
    where id = v_referral.id and status = 'pending';
  end loop;
end;
$$;
revoke all on function public.nexochek_qualify_referral(uuid) from public, anon, authenticated;

create or replace function public.nexochek_check_device_referral_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referred_user_id uuid;
begin
  for v_referred_user_id in
    select distinct r.referred_user_id
    from public.referrals r
    where r.status = 'pending'
      and r.referred_user_id is not null
      and (r.referred_user_id = new.user_id or r.referrer_id = new.user_id)
  loop
    perform public.nexochek_qualify_referral(v_referred_user_id);
  end loop;
  return new;
end;
$$;
revoke all on function public.nexochek_check_device_referral_link() from public, anon, authenticated;
drop trigger if exists device_account_links_check_referrals on public.device_account_links;
create trigger device_account_links_check_referrals
  after insert on public.device_account_links
  for each row execute function public.nexochek_check_device_referral_link();

create or replace function public.nexochek_record_referral_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.referral_activity(movement_id, user_id, kind, amount, recorded_at)
  values (new.id, new.user_id, new.kind, new.amount, clock_timestamp())
  on conflict (movement_id) do nothing;
  perform public.nexochek_qualify_referral(new.user_id);
  return new;
end;
$$;
revoke all on function public.nexochek_record_referral_activity() from public, anon, authenticated;
drop trigger if exists movements_record_referral_activity on public.movements;
create trigger movements_record_referral_activity
  after insert on public.movements
  for each row execute function public.nexochek_record_referral_activity();
