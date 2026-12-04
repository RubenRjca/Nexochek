-- Nexochek · esquema inicial para Supabase PostgreSQL
-- Ejecutar desde Supabase CLI (supabase db push) o SQL Editor.
-- RLS se habilita para todas las tablas públicas; las políticas limitan cada fila a su propietario o participante autorizado.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default 'Mi cuenta' check (char_length(btrim(full_name)) between 1 and 120),
  username text check (username is null or char_length(username) <= 32),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2000000),
  phone text check (phone is null or char_length(phone) <= 32),
  country text not null default 'VE' check (country in ('VE', 'CO', 'PE')),
  currency text not null default 'VES' check (currency in ('VES', 'COP', 'PEN')),
  vehicle_type text not null default 'Moto' check (char_length(btrim(vehicle_type)) between 1 and 80),
  plan_status text not null default 'trial' check (plan_status in ('trial', 'active', 'expired', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  country text not null default 'VE' check (country in ('VE', 'CO', 'PE')),
  currency text not null default 'VES' check (currency in ('VES', 'COP', 'PEN')),
  exchange_rate numeric(16, 4) not null default 44.5 check (exchange_rate > 0),
  daily_goal numeric(16, 2) not null default 180 check (daily_goal >= 0),
  weekly_goal numeric(16, 2) not null default 900 check (weekly_goal >= 0),
  week_starts_on smallint not null default 1 check (week_starts_on in (0, 1)),
  vehicle_type text not null default 'Moto' check (char_length(btrim(vehicle_type)) between 1 and 80),
  wear_cost_per_km numeric(16, 4) not null default 0 check (wear_cost_per_km >= 0),
  platforms jsonb not null default '[]'::jsonb check (case when jsonb_typeof(platforms) = 'array' then jsonb_array_length(platforms) <= 50 else false end),
  reminder text not null default '' check (char_length(reminder) <= 160),
  reminder_date date,
  theme text not null default 'light' check (theme in ('light', 'dark')),
  updated_at timestamptz not null default now()
);

-- La representación JSONB ofrece un guardado compacto para la app inicial.
-- Esta tabla permite evolucionar después a edición/sincronización por plataforma.
create table if not exists public.user_platforms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform_key text not null check (char_length(btrim(platform_key)) between 1 and 64),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  color text not null default '#3978ff' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  commission_rate numeric(6, 3) not null default 0 check (commission_rate >= 0 and commission_rate <= 100),
  cutoff_day smallint not null default 0 check (cutoff_day between 0 and 6),
  badge text not null default '✦' check (char_length(badge) <= 8),
  logo_url text check (logo_url is null or char_length(logo_url) <= 2048),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, platform_key)
);

create table if not exists public.movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(16, 2) not null check (amount > 0),
  tip_amount numeric(16, 2) not null default 0 check (tip_amount >= 0),
  platform_key text not null default 'particular' check (char_length(btrim(platform_key)) between 1 and 64),
  payment_method text not null default 'cash' check (payment_method in ('cash', 'transfer', 'digital', 'delivery')),
  category text check (category is null or char_length(category) <= 80),
  kilometers numeric(10, 2) check (kilometers is null or kilometers >= 0),
  note text check (note is null or char_length(note) <= 1000),
  commission_rate numeric(6, 3) not null default 0 check (commission_rate >= 0 and commission_rate <= 100),
  exchange_rate numeric(16, 4) not null default 1 check (exchange_rate > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists movements_user_created_idx on public.movements (user_id, created_at desc);
create index if not exists movements_user_platform_idx on public.movements (user_id, platform_key, created_at desc);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  period text not null check (period in ('daily', 'weekly')),
  amount numeric(16, 2) not null check (amount >= 0),
  currency text not null default 'VES' check (currency in ('VES', 'COP', 'PEN')),
  starts_on date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, period)
);

create table if not exists public.vehicle_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  due_date date,
  odometer_km numeric(12, 2) check (odometer_km is null or odometer_km >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^NEXO-[A-Z0-9]{6,12}$'),
  bonus_days integer not null default 7 check (bonus_days between 0 and 3650),
  created_at timestamptz not null default now()
);

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users (id) on delete cascade,
  referred_user_id uuid references auth.users (id) on delete set null,
  referral_code text not null check (referral_code ~ '^NEXO-[A-Z0-9]{6,12}$'),
  status text not null default 'pending' check (status in ('pending', 'qualified', 'rewarded', 'cancelled')),
  bonus_days integer not null default 7 check (bonus_days between 0 and 3650),
  qualified_at timestamptz,
  rewarded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (referred_user_id)
);
create index if not exists referrals_referrer_created_idx on public.referrals (referrer_id, created_at desc);

-- El catálogo es editable por el backend/service role; las cuentas solo lo consultan.
create table if not exists public.plan_catalog (
  id text primary key,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  duration_days integer not null check (duration_days in (30, 90, 365)),
  price_usd numeric(10, 2) not null check (price_usd >= 0),
  currency text not null default 'USD' check (currency = 'USD'),
  description text not null default '' check (char_length(description) <= 500),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text references public.plan_catalog (id) on delete set null,
  status text not null default 'trial' check (status in ('trial', 'active', 'expired', 'paused')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz check (ends_at is null or ends_at >= starts_at),
  referral_code_used text check (referral_code_used is null or referral_code_used ~ '^NEXO-[A-Z0-9]{6,12}$'),
  provider_reference text check (provider_reference is null or char_length(provider_reference) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_user_created_idx on public.user_subscriptions (user_id, created_at desc);

insert into public.plan_catalog (id, name, duration_days, price_usd, description, sort_order)
values
  ('start', 'Inicio', 30, 2.00, 'Un mes de control para tus jornadas.', 1),
  ('route', 'En ruta', 90, 5.00, 'Tres meses de claridad financiera.', 2),
  ('year', 'A tu ritmo', 365, 15.00, 'Un año completo de Nexochek.', 3)
on conflict (id) do nothing;

create or replace function public.nexochek_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at before update on public.profiles for each row execute function public.nexochek_touch_updated_at();
drop trigger if exists user_settings_touch_updated_at on public.user_settings;
create trigger user_settings_touch_updated_at before update on public.user_settings for each row execute function public.nexochek_touch_updated_at();
drop trigger if exists user_platforms_touch_updated_at on public.user_platforms;
create trigger user_platforms_touch_updated_at before update on public.user_platforms for each row execute function public.nexochek_touch_updated_at();
drop trigger if exists movements_touch_updated_at on public.movements;
create trigger movements_touch_updated_at before update on public.movements for each row execute function public.nexochek_touch_updated_at();
drop trigger if exists goals_touch_updated_at on public.goals;
create trigger goals_touch_updated_at before update on public.goals for each row execute function public.nexochek_touch_updated_at();
drop trigger if exists reminders_touch_updated_at on public.vehicle_reminders;
create trigger reminders_touch_updated_at before update on public.vehicle_reminders for each row execute function public.nexochek_touch_updated_at();
drop trigger if exists subscriptions_touch_updated_at on public.user_subscriptions;
create trigger subscriptions_touch_updated_at before update on public.user_subscriptions for each row execute function public.nexochek_touch_updated_at();

-- Validate platform JSON at the database boundary even if a caller bypasses the UI.
create or replace function public.nexochek_validate_user_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  platform_item jsonb;
  platform_id text;
  platform_name text;
  platform_color text;
  platform_commission text;
  platform_cutoff_day text;
  platform_badge text;
  logo_data text;
  seen_ids text[] := array[]::text[];
begin
  if jsonb_typeof(new.platforms) <> 'array' or jsonb_array_length(new.platforms) > 50 then
    raise exception 'Platforms must be an array containing at most 50 entries' using errcode = '22023';
  end if;

  for platform_item in select value from jsonb_array_elements(new.platforms) as platform_values(value) loop
    if jsonb_typeof(platform_item) <> 'object' then
      raise exception 'Each platform must be an object' using errcode = '22023';
    end if;

    platform_id := btrim(coalesce(platform_item ->> 'id', ''));
    platform_name := btrim(coalesce(platform_item ->> 'name', ''));
    platform_color := coalesce(platform_item ->> 'color', '');
    platform_commission := coalesce(platform_item ->> 'commission', '');
    platform_cutoff_day := coalesce(platform_item ->> 'cutoffDay', '');
    platform_badge := coalesce(platform_item ->> 'badge', '');
    logo_data := platform_item ->> 'logoData';

    if platform_id = '' or char_length(platform_id) > 64 or platform_id = any(seen_ids) then
      raise exception 'Platform identifiers must be unique and 1-64 characters' using errcode = '22023';
    end if;
    if platform_name = '' or char_length(platform_name) > 80 then
      raise exception 'Platform names must contain 1-80 characters' using errcode = '22023';
    end if;
    if platform_color !~ '^#[0-9A-Fa-f]{6}$' then
      raise exception 'Platform color must be a six-digit hex value' using errcode = '22023';
    end if;
    if platform_commission !~ '^[0-9]{1,3}([.][0-9]{1,3})?$' then
      raise exception 'Platform commission must be a valid number' using errcode = '22023';
    end if;
    if platform_commission::numeric > 100 then
      raise exception 'Platform commission must be between 0 and 100' using errcode = '22023';
    end if;
    if platform_cutoff_day !~ '^[0-6]$' then
      raise exception 'Platform cutoff day must be between 0 and 6' using errcode = '22023';
    end if;
    if char_length(platform_badge) > 8 then
      raise exception 'Platform badge is too long' using errcode = '22023';
    end if;
    if logo_data is not null and (char_length(logo_data) > 1000000 or logo_data not like 'data:image/%;base64,%') then
      raise exception 'Platform logo must be a bounded image data URL' using errcode = '22023';
    end if;

    seen_ids := array_append(seen_ids, platform_id);
  end loop;

  return new;
end;
$$;

drop trigger if exists user_settings_validate_platforms on public.user_settings;
create trigger user_settings_validate_platforms before insert or update on public.user_settings for each row execute function public.nexochek_validate_user_settings();

-- Movement writes go through a security-definer RPC that derives ownership from auth.uid().
create or replace function public.nexochek_save_movement(
  p_id uuid,
  p_kind text,
  p_amount numeric,
  p_tip_amount numeric,
  p_platform_key text,
  p_payment_method text,
  p_category text,
  p_kilometers numeric,
  p_note text,
  p_commission_rate numeric,
  p_exchange_rate numeric,
  p_created_at timestamptz
)
returns public.movements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_created_at timestamptz := coalesce(p_created_at, now());
  saved public.movements%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'Movement id is required' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('income', 'expense') then
    raise exception 'Invalid movement kind' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 99999999999999.99 or p_amount <> round(p_amount, 2) then
    raise exception 'Amount is outside the accepted range' using errcode = '22023';
  end if;
  if p_tip_amount is null or p_tip_amount < 0 or p_tip_amount > 99999999999999.99 or p_tip_amount <> round(p_tip_amount, 2) or (p_kind = 'expense' and p_tip_amount <> 0) then
    raise exception 'Invalid tip amount' using errcode = '22023';
  end if;
  if p_platform_key is null or char_length(btrim(p_platform_key)) not between 1 and 64 then
    raise exception 'Invalid platform key' using errcode = '22023';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'transfer', 'digital', 'delivery') then
    raise exception 'Invalid payment method' using errcode = '22023';
  end if;
  if p_category is not null and char_length(p_category) > 80 then
    raise exception 'Category is too long' using errcode = '22023';
  end if;
  if p_kilometers is not null and (p_kilometers < 0 or p_kilometers > 99999999.99 or p_kilometers <> round(p_kilometers, 2)) then
    raise exception 'Kilometers are outside the accepted range' using errcode = '22023';
  end if;
  if p_note is not null and char_length(p_note) > 1000 then
    raise exception 'Note is too long' using errcode = '22023';
  end if;
  if p_commission_rate is null or p_commission_rate < 0 or p_commission_rate > 100 or p_commission_rate <> round(p_commission_rate, 3) then
    raise exception 'Commission must be between 0 and 100 percent' using errcode = '22023';
  end if;
  if p_exchange_rate is null or p_exchange_rate <= 0 or p_exchange_rate > 999999999999.9999 or p_exchange_rate <> round(p_exchange_rate, 4) then
    raise exception 'Exchange rate is outside the accepted range' using errcode = '22023';
  end if;
  if v_created_at > now() + interval '5 minutes' then
    raise exception 'Movement date cannot be in the future' using errcode = '22023';
  end if;

  insert into public.movements (
    id, user_id, kind, amount, tip_amount, platform_key, payment_method,
    category, kilometers, note, commission_rate, exchange_rate, created_at
  ) values (
    p_id, v_user_id, p_kind, p_amount, p_tip_amount, btrim(p_platform_key), p_payment_method,
    nullif(btrim(coalesce(p_category, '')), ''), p_kilometers, nullif(btrim(coalesce(p_note, '')), ''),
    p_commission_rate, p_exchange_rate, v_created_at
  )
  on conflict (id) do update set
    kind = excluded.kind,
    amount = excluded.amount,
    tip_amount = excluded.tip_amount,
    platform_key = excluded.platform_key,
    payment_method = excluded.payment_method,
    category = excluded.category,
    kilometers = excluded.kilometers,
    note = excluded.note,
    commission_rate = excluded.commission_rate,
    exchange_rate = excluded.exchange_rate,
    created_at = excluded.created_at
  where public.movements.user_id = v_user_id
  returning * into saved;

  if not found then
    raise exception 'Movement does not belong to the authenticated user' using errcode = '42501';
  end if;
  return saved;
end;
$$;

create or replace function public.nexochek_delete_movement(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'Movement id is required' using errcode = '22023';
  end if;
  delete from public.movements where id = p_id and user_id = auth.uid();
  return found;
end;
$$;

revoke all on function public.nexochek_save_movement(uuid, text, numeric, numeric, text, text, text, numeric, text, numeric, numeric, timestamptz) from public, anon;
grant execute on function public.nexochek_save_movement(uuid, text, numeric, numeric, text, text, text, numeric, text, numeric, numeric, timestamptz) to authenticated;
revoke all on function public.nexochek_delete_movement(uuid) from public, anon;
grant execute on function public.nexochek_delete_movement(uuid) to authenticated;

create or replace function public.nexochek_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_country text;
  selected_currency text;
  selected_name text;
  selected_rate numeric;
  invited_code text;
  invited_by uuid;
  invited_bonus integer;
begin
  selected_country := case when new.raw_user_meta_data ->> 'country' in ('VE', 'CO', 'PE') then new.raw_user_meta_data ->> 'country' else 'VE' end;
  selected_currency := case selected_country when 'CO' then 'COP' when 'PE' then 'PEN' else 'VES' end;
  selected_rate := case selected_country when 'CO' then 4050 when 'PE' then 3.72 else 44.5 end;
  selected_name := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), nullif(split_part(coalesce(new.email, new.phone, 'Mi cuenta'), '@', 1), ''), 'Mi cuenta'), 120);

  insert into public.profiles (id, full_name, phone, country, currency)
  values (new.id, selected_name, new.phone, selected_country, selected_currency)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id, country, currency, exchange_rate, platforms)
  values (new.id, selected_country, selected_currency, selected_rate,
    '[{"id":"viajes","name":"Viajes","color":"#3978ff","commission":12,"cutoffDay":0,"badge":"↗"},{"id":"delivery","name":"Delivery","color":"#f27b4c","commission":10,"cutoffDay":0,"badge":"✦"},{"id":"particular","name":"Particular","color":"#34a788","commission":0,"cutoffDay":0,"badge":"✳"}]'::jsonb)
  on conflict (user_id) do nothing;

  insert into public.goals (user_id, period, amount, currency)
  values (new.id, 'daily', 180, selected_currency), (new.id, 'weekly', 900, selected_currency)
  on conflict (user_id, period) do nothing;

  insert into public.referral_codes (owner_id, code, bonus_days)
  values (new.id, 'NEXO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), 7)
  on conflict (owner_id) do nothing;

  invited_code := upper(left(trim(coalesce(new.raw_user_meta_data ->> 'referral_code', '')), 17));
  if invited_code <> '' then
    select owner_id, bonus_days into invited_by, invited_bonus
    from public.referral_codes
    where upper(code) = invited_code
    limit 1;

    if invited_by is not null and invited_by <> new.id then
      insert into public.referrals (referrer_id, referred_user_id, referral_code, status, bonus_days)
      values (invited_by, new.id, invited_code, 'pending', coalesce(invited_bonus, 7))
      on conflict (referred_user_id) do nothing;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_nexochek on auth.users;
create trigger on_auth_user_created_nexochek after insert on auth.users for each row execute function public.nexochek_handle_new_user();

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.user_platforms enable row level security;
alter table public.movements enable row level security;
alter table public.goals enable row level security;
alter table public.vehicle_reminders enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referrals enable row level security;
alter table public.plan_catalog enable row level security;
alter table public.user_subscriptions enable row level security;

-- Explicit least-privilege grants complement RLS (do not rely on project defaults).
revoke all on table public.profiles, public.user_settings, public.user_platforms, public.movements, public.goals, public.vehicle_reminders, public.referral_codes, public.referrals, public.plan_catalog, public.user_subscriptions from anon, authenticated;
grant select on table public.profiles, public.user_settings, public.user_platforms, public.movements, public.goals, public.vehicle_reminders, public.referral_codes, public.referrals, public.user_subscriptions to authenticated;
grant update (full_name, username, avatar_url, phone, country, currency, vehicle_type) on table public.profiles to authenticated;
grant insert, update on table public.user_settings to authenticated;
grant insert, update, delete on table public.user_platforms, public.goals, public.vehicle_reminders to authenticated;
grant select on table public.plan_catalog to anon, authenticated;

-- Quitar policies previas de esta migración hace que sea seguro volver a aplicarla.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
-- Prevent self-elevation by denying edits to plan_status and other server-owned columns.
revoke update on table public.profiles from anon, authenticated;
grant update (full_name, username, avatar_url, phone, country, currency, vehicle_type) on table public.profiles to authenticated;

drop policy if exists "settings_select_own" on public.user_settings;
create policy "settings_select_own" on public.user_settings for select to authenticated using (auth.uid() = user_id);
drop policy if exists "settings_insert_own" on public.user_settings;
create policy "settings_insert_own" on public.user_settings for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "settings_update_own" on public.user_settings;
create policy "settings_update_own" on public.user_settings for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "platforms_select_own" on public.user_platforms;
create policy "platforms_select_own" on public.user_platforms for select to authenticated using (auth.uid() = user_id);
drop policy if exists "platforms_insert_own" on public.user_platforms;
create policy "platforms_insert_own" on public.user_platforms for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "platforms_update_own" on public.user_platforms;
create policy "platforms_update_own" on public.user_platforms for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "platforms_delete_own" on public.user_platforms;
create policy "platforms_delete_own" on public.user_platforms for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "movements_select_own" on public.movements;
create policy "movements_select_own" on public.movements for select to authenticated using (auth.uid() = user_id);
drop policy if exists "movements_insert_own" on public.movements;
drop policy if exists "movements_update_own" on public.movements;
drop policy if exists "movements_delete_own" on public.movements;
-- Authenticated clients have read-own access only; writes use the validated RPCs above.

drop policy if exists "goals_select_own" on public.goals;
create policy "goals_select_own" on public.goals for select to authenticated using (auth.uid() = user_id);
drop policy if exists "goals_insert_own" on public.goals;
create policy "goals_insert_own" on public.goals for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "goals_update_own" on public.goals;
create policy "goals_update_own" on public.goals for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "goals_delete_own" on public.goals;
create policy "goals_delete_own" on public.goals for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "reminders_select_own" on public.vehicle_reminders;
create policy "reminders_select_own" on public.vehicle_reminders for select to authenticated using (auth.uid() = user_id);
drop policy if exists "reminders_insert_own" on public.vehicle_reminders;
create policy "reminders_insert_own" on public.vehicle_reminders for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "reminders_update_own" on public.vehicle_reminders;
create policy "reminders_update_own" on public.vehicle_reminders for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "reminders_delete_own" on public.vehicle_reminders;
create policy "reminders_delete_own" on public.vehicle_reminders for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "referral_codes_select_own" on public.referral_codes;
create policy "referral_codes_select_own" on public.referral_codes for select to authenticated using (auth.uid() = owner_id);
-- Los códigos se generan en el trigger; cambios de bonificación solo mediante backend privilegiado.
drop policy if exists "referrals_select_participant" on public.referrals;
create policy "referrals_select_participant" on public.referrals for select to authenticated using (auth.uid() = referrer_id or auth.uid() = referred_user_id);
-- No se permite que clientes acrediten sus propios referidos: backend/service role administra altas y recompensas.

drop policy if exists "plans_select_active" on public.plan_catalog;
create policy "plans_select_active" on public.plan_catalog for select to anon, authenticated using (is_active = true);

drop policy if exists "subscriptions_select_own" on public.user_subscriptions;
create policy "subscriptions_select_own" on public.user_subscriptions for select to authenticated using (auth.uid() = user_id);
-- Solo backend/service role puede crear/modificar licencias y suscripciones.

-- Recomendación de despliegue: Storage debe ser privado y aplicar políticas propias
-- si se habilitan fotografías o insignias alojadas en la nube.
