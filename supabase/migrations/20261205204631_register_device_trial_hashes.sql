-- Nexochek · hash first-party, consent-based de-duplication for the 30-day trial.
-- A browser hash is probabilistic and is not hardware attestation or a guaranteed device ID.

create table if not exists public.device_trial_hashes (
  device_hash text primary key
    check (device_hash ~ '^[0-9a-f]{64}$'),
  device_match_hash text not null
    check (device_match_hash ~ '^[0-9a-f]{64}$'),
  device_id uuid not null,
  first_seen_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp()
);

create index if not exists device_trial_hashes_match_idx
  on public.device_trial_hashes(device_match_hash);

alter table public.device_trial_hashes enable row level security;
revoke all on table public.device_trial_hashes from public, anon, authenticated;
comment on table public.device_trial_hashes is
  'Solo hashes SHA-256 consentidos de instalación y señales generales del navegador; no almacena los atributos fuente ni acredita identidad física.';

create table if not exists public.device_trial_hash_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  consent_version text not null check (consent_version = 'v1'),
  accepted_at timestamptz not null default clock_timestamp()
);
alter table public.device_trial_hash_consents enable row level security;
revoke all on table public.device_trial_hash_consents from public, anon, authenticated;
comment on table public.device_trial_hash_consents is
  'Registro privado del consentimiento explícito para usar hashes seudónimos al administrar la prueba por dispositivo.';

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
  v_now timestamptz := clock_timestamp();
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

  return public.nexochek_claim_device_trial(p_device_id);
end;
$$;

revoke all on function public.nexochek_claim_device_trial_with_hash(uuid, text, text, text) from public, anon;
grant execute on function public.nexochek_claim_device_trial_with_hash(uuid, text, text, text) to authenticated;
