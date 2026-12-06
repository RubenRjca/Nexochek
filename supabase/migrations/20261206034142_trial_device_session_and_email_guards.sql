-- NexoCheck · disposable-email guard, active-device registration, and server-derived trial days.
-- Existing subscriptions and account data are preserved; the email rule applies only to new Auth users.

-- Track the installation attached to the one active Auth session. This is a random
-- first-party installation UUID already covered by the explicit trial/device consent.
alter table public.user_active_sessions
  add column if not exists active_device_id uuid,
  add column if not exists active_device_registered_at timestamptz,
  add column if not exists active_device_last_seen_at timestamptz;

comment on column public.user_active_sessions.active_device_id is
  'Random first-party installation UUID associated with the currently active session; not a hardware identifier.';
comment on column public.user_active_sessions.active_device_registered_at is
  'Server timestamp when this installation first became the account active device.';
comment on column public.user_active_sessions.active_device_last_seen_at is
  'Server timestamp when the active installation last passed the consented device-trial check.';

create or replace function public.nexochek_clear_replaced_session_device()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.session_id is distinct from old.session_id then
    new.active_device_id := null;
    new.active_device_registered_at := null;
    new.active_device_last_seen_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.nexochek_clear_replaced_session_device() from public, anon, authenticated, service_role;

drop trigger if exists user_active_sessions_clear_device_on_replace on public.user_active_sessions;
create trigger user_active_sessions_clear_device_on_replace
  before update of session_id on public.user_active_sessions
  for each row execute function public.nexochek_clear_replaced_session_device();

-- Server-side safeguard applies to email and OAuth signups, but never updates or
-- locks accounts that already exist. Domain matching also blocks subdomains.
create or replace function public.nexochek_block_disposable_auth_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain text;
begin
  v_domain := lower(trim(trailing '.' from split_part(coalesce(new.email, ''), '@', 2)));

  if exists (
    select 1
    from unnest(array[
      '10minutemail.com', '10minutemail.net',
      '1secmail.com', '1secmail.net', '1secmail.org', '1secmail.xyz',
      'burnermail.io', 'burner.kiwi', 'cool.fr.nf', 'dispostable.com',
      'emailondeck.com', 'fakeinbox.com', 'getnada.com', 'grr.la',
      'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamailblock.com',
      'harakirimail.com', 'maildrop.cc', 'mailinator.com', 'mailinator.net',
      'mailinator.org', 'mailinator2.com', 'mintemail.com', 'moakt.com', 'nada.email',
      'sharklasers.com', 'temp-mail.io', 'temp-mail.org', 'tempail.com',
      'tempmail.com', 'tempmail.net', 'throwawaymail.com', 'trashmail.com',
      'trashmail.net', 'yopmail.com', 'yopmail.fr', 'yopmail.net'
    ]::text[]) as blocked(domain)
    where v_domain = blocked.domain
      or right(v_domain, length(blocked.domain) + 1) = '.' || blocked.domain
  ) then
    raise exception 'Disposable email addresses are not allowed for registration'
      using errcode = '23514';
  end if;

  return new;
end;
$$;
revoke all on function public.nexochek_block_disposable_auth_email() from public, anon, authenticated, service_role;

drop trigger if exists nexochek_block_disposable_email on auth.users;
create trigger nexochek_block_disposable_email
  before insert on auth.users
  for each row execute function public.nexochek_block_disposable_auth_email();

-- Preserve the existing hash/consent checks and account/device trial clock. Record
-- the active installation only after server-side consent and session validation.
create or replace function public.nexochek_claim_device_trial_with_hash(
  p_device_id uuid,
  p_device_hash text,
  p_device_match_hash text,
  p_consent_version text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_device_hash text := lower(coalesce(p_device_hash, ''));
  v_device_match_hash text := lower(coalesce(p_device_match_hash, ''));
  v_session_id uuid;
  v_now timestamptz := clock_timestamp();
  v_expires_at timestamptz;
  v_trial_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if p_device_id is null then
    raise exception 'Installation id is required' using errcode = '22023';
  end if;
  if v_device_hash !~ '^[0-9a-f]{64}$' or v_device_match_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Valid SHA-256 device hashes are required' using errcode = '22023';
  end if;
  if not public.nexochek_is_active_session() then
    raise exception 'This account session was replaced on another device' using errcode = '42501';
  end if;
  if p_consent_version is distinct from 'v1' then
    raise exception 'Explicit device-trial consent is required' using errcode = '42501';
  end if;

  begin
    v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when invalid_text_representation then
    raise exception 'A valid active session is required' using errcode = '42501';
  end;
  if v_session_id is null then
    raise exception 'A valid active session is required' using errcode = '42501';
  end if;

  insert into public.device_trial_hash_consents(user_id, consent_version, accepted_at)
  values (v_user_id, 'v1', v_now)
  on conflict (user_id) do nothing;

  -- Serialize hash matching to avoid two concurrent claims splitting an installation group.
  perform pg_advisory_xact_lock(hashtextextended('nexochek:device-trial-hash:v1', 0));

  insert into public.device_trial_hashes(device_hash, device_match_hash, device_id, first_seen_at, last_seen_at)
  values (v_device_hash, v_device_match_hash, p_device_id, v_now, v_now)
  on conflict (device_hash) do update
    set last_seen_at = excluded.last_seen_at
    where public.device_trial_hashes.device_match_hash = excluded.device_match_hash
      and public.device_trial_hashes.device_id = excluded.device_id;

  if not exists (
    select 1 from public.device_trial_hashes h
    where h.device_hash = v_device_hash
      and h.device_match_hash = v_device_match_hash
      and h.device_id = p_device_id
  ) then
    raise exception 'The device hash is already associated with another installation' using errcode = '23505';
  end if;

  -- A matching pseudonymous hash reconnects the current installation to earlier
  -- trial clocks. The existing claim RPC keeps the earliest server-side clock.
  with matched_devices as (
    select h.device_id
    from public.device_trial_hashes h
    where h.device_match_hash = v_device_match_hash
    union
    select p_device_id
  )
  insert into public.device_account_links(device_id, user_id)
  select m.device_id, v_user_id
  from matched_devices m
  on conflict (device_id, user_id) do nothing;

  v_trial_result := public.nexochek_claim_device_trial(p_device_id);
  v_now := clock_timestamp();
  v_expires_at := nullif(v_trial_result ->> 'expires_at', '')::timestamptz;

  update public.user_active_sessions
  set active_device_id = p_device_id,
      active_device_registered_at = case
        when active_device_id is distinct from p_device_id then v_now
        else coalesce(active_device_registered_at, v_now)
      end,
      active_device_last_seen_at = v_now,
      updated_at = v_now
  where user_id = v_user_id
    and session_id = v_session_id;
  if not found then
    raise exception 'This account session was replaced on another device' using errcode = '42501';
  end if;

  return v_trial_result || jsonb_build_object(
    'remaining_days', case
      when v_expires_at is null then null
      else greatest(0, ceil(extract(epoch from (v_expires_at - v_now)) / 86400)::integer)
    end,
    'device_registered', true,
    'server_now', v_now
  );
end;
$$;

revoke all on function public.nexochek_claim_device_trial_with_hash(uuid, text, text, text) from public, anon;
grant execute on function public.nexochek_claim_device_trial_with_hash(uuid, text, text, text) to authenticated;
revoke all on function public.nexochek_claim_device_trial_with_hash(uuid, text, text, text) from service_role;
grant execute on function public.nexochek_claim_device_trial_with_hash(uuid, text, text, text) to authenticated;
