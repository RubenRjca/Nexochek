-- Server-mediated payments and time-bounded pass activation.
-- Provider credentials never belong in these tables or in the browser bundle.

create table if not exists public.payment_settings (
  singleton boolean primary key default true check (singleton),
  fx_rates jsonb not null default '{"VE":44.5,"CO":4050,"PE":3.72}'::jsonb,
  airtm_username text check (airtm_username is null or char_length(airtm_username) <= 120),
  airtm_link text check (airtm_link is null or char_length(airtm_link) <= 500),
  binance_usdt_address text check (binance_usdt_address is null or char_length(binance_usdt_address) <= 200),
  binance_network text check (binance_network is null or char_length(binance_network) <= 40),
  binance_payment_link text check (binance_payment_link is null or char_length(binance_payment_link) <= 500),
  ubii_enabled boolean not null default false,
  binance_enabled boolean not null default false,
  airtm_enabled boolean not null default false,
  sandbox_mode boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(fx_rates) = 'object')
);
insert into public.payment_settings(singleton) values (true) on conflict (singleton) do nothing;

create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.plan_catalog(id) on delete restrict,
  pass_days integer not null check (pass_days in (30, 90, 365)),
  provider text not null check (provider in ('ubii', 'binance', 'airtm')),
  payment_method text not null check (payment_method in ('ubii_card', 'ubii_c2p', 'binance_usdt', 'airtm')),
  country text not null check (country in ('VE', 'CO', 'PE')),
  price_usd numeric(12,2) not null check (price_usd > 0),
  amount_due numeric(18,2) not null check (amount_due > 0),
  currency text not null check (currency in ('USD', 'USDT', 'VES')),
  fx_rate numeric(18,4) not null check (fx_rate > 0),
  environment text not null default 'sandbox' check (environment in ('sandbox', 'production')),
  status text not null default 'pending' check (status in ('pending', 'submitted', 'approved', 'declined', 'cancelled')),
  provider_reference text check (provider_reference is null or char_length(provider_reference) between 1 and 160),
  provider_event_id text check (provider_event_id is null or char_length(provider_event_id) between 1 and 160),
  phone_last4 text check (phone_last4 is null or phone_last4 ~ '^[0-9]{4}$'),
  paid_at timestamptz,
  expires_at timestamptz not null default (now() + interval '2 hours'),
  credited_subscription_id uuid references public.user_subscriptions(id) on delete set null,
  gateway_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(gateway_metadata) = 'object' and pg_column_size(gateway_metadata) <= 16000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_orders_user_created_idx on public.payment_orders(user_id, created_at desc);
create index if not exists payment_orders_pending_idx on public.payment_orders(status, expires_at) where status in ('pending', 'submitted');
create unique index if not exists payment_orders_provider_reference_uidx
  on public.payment_orders(provider, provider_reference) where provider_reference is not null;
create unique index if not exists payment_orders_provider_event_uidx
  on public.payment_orders(provider, provider_event_id) where provider_event_id is not null;

alter table public.payment_settings enable row level security;
alter table public.payment_orders enable row level security;
revoke all on public.payment_settings from public, anon, authenticated;
revoke all on public.payment_orders from public, anon, authenticated;
grant all on public.payment_settings to service_role;
grant all on public.payment_orders to service_role;
grant select on public.payment_orders to authenticated;
create policy payment_orders_select_own on public.payment_orders
  for select to authenticated
  using (user_id = auth.uid() and public.nexochek_is_active_session());

create or replace function public.nexochek_is_payment_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'payment_admin', 'false') = 'true'
    or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );
$$;
revoke all on function public.nexochek_is_payment_admin() from public, anon;
grant execute on function public.nexochek_is_payment_admin() to authenticated;

create or replace function public.nexochek_get_payment_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  settings public.payment_settings%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if not public.nexochek_is_active_session() then
    raise exception 'An active account session is required' using errcode = '42501';
  end if;
  select * into settings from public.payment_settings where singleton = true;
  if not found then
    raise exception 'Payment settings are not configured' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'fx_rates', settings.fx_rates,
    'airtm_username', settings.airtm_username,
    'airtm_link', settings.airtm_link,
    'binance_usdt_address', settings.binance_usdt_address,
    'binance_network', settings.binance_network,
    'binance_payment_link', settings.binance_payment_link,
    'ubii_enabled', settings.ubii_enabled,
    'binance_enabled', settings.binance_enabled,
    'airtm_enabled', settings.airtm_enabled,
    'sandbox_mode', settings.sandbox_mode,
    'is_admin', public.nexochek_is_payment_admin()
  );
end;
$$;
revoke all on function public.nexochek_get_payment_config() from public, anon;
grant execute on function public.nexochek_get_payment_config() to authenticated;

create or replace function public.nexochek_update_payment_settings(
  p_fx_rates jsonb,
  p_airtm_username text,
  p_airtm_link text,
  p_binance_usdt_address text,
  p_binance_network text,
  p_binance_payment_link text,
  p_ubii_enabled boolean,
  p_binance_enabled boolean,
  p_airtm_enabled boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_country text;
  v_rate numeric;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if not public.nexochek_is_active_session() then
    raise exception 'An active account session is required' using errcode = '42501';
  end if;
  if not public.nexochek_is_payment_admin() then
    raise exception 'Payment administrator role is required' using errcode = '42501';
  end if;
  if p_fx_rates is null or jsonb_typeof(p_fx_rates) <> 'object'
    or not (p_fx_rates ? 'VE') or not (p_fx_rates ? 'CO') or not (p_fx_rates ? 'PE') then
    raise exception 'FX rates for VE, CO, and PE are required' using errcode = '22023';
  end if;
  for v_country in select unnest(array['VE', 'CO', 'PE']::text[]) loop
    if coalesce(p_fx_rates ->> v_country, '') !~ '^[0-9]+([.][0-9]{1,4})?$' then
      raise exception 'Invalid FX rate for %', v_country using errcode = '22023';
    end if;
    v_rate := (p_fx_rates ->> v_country)::numeric;
    if v_rate <= 0 or v_rate > 999999999999.9999 then
      raise exception 'FX rate is outside the accepted range for %', v_country using errcode = '22023';
    end if;
  end loop;
  if p_airtm_username is not null and char_length(btrim(p_airtm_username)) > 120 then
    raise exception 'Airtm username is too long' using errcode = '22023';
  end if;
  if p_airtm_link is not null and btrim(p_airtm_link) <> ''
    and btrim(p_airtm_link) !~* '^https://(www[.])?airtm[.]me(/[[:alnum:]_?=./&%-]*)?$' then
    raise exception 'Airtm link must use the https://airtm.me domain' using errcode = '22023';
  end if;
  if p_binance_usdt_address is not null and char_length(btrim(p_binance_usdt_address)) > 200 then
    raise exception 'Binance USDT address is too long' using errcode = '22023';
  end if;
  if p_binance_network is not null and char_length(btrim(p_binance_network)) > 40 then
    raise exception 'Binance network is too long' using errcode = '22023';
  end if;
  if p_binance_payment_link is not null and btrim(p_binance_payment_link) <> ''
    and btrim(p_binance_payment_link) !~* '^https://[^[:space:]]{1,480}$' then
    raise exception 'Binance payment link must use HTTPS' using errcode = '22023';
  end if;

  insert into public.payment_settings (
    singleton, fx_rates, airtm_username, airtm_link, binance_usdt_address, binance_network,
    binance_payment_link, ubii_enabled, binance_enabled, airtm_enabled, updated_by, updated_at
  ) values (
    true, p_fx_rates, nullif(btrim(coalesce(p_airtm_username, '')), ''), nullif(btrim(coalesce(p_airtm_link, '')), ''),
    nullif(btrim(coalesce(p_binance_usdt_address, '')), ''), nullif(btrim(coalesce(p_binance_network, '')), ''),
    nullif(btrim(coalesce(p_binance_payment_link, '')), ''), coalesce(p_ubii_enabled, false),
    coalesce(p_binance_enabled, false), coalesce(p_airtm_enabled, false), auth.uid(), now()
  )
  on conflict (singleton) do update set
    fx_rates = excluded.fx_rates,
    airtm_username = excluded.airtm_username,
    airtm_link = excluded.airtm_link,
    binance_usdt_address = excluded.binance_usdt_address,
    binance_network = excluded.binance_network,
    binance_payment_link = excluded.binance_payment_link,
    ubii_enabled = excluded.ubii_enabled,
    binance_enabled = excluded.binance_enabled,
    airtm_enabled = excluded.airtm_enabled,
    updated_by = excluded.updated_by,
    updated_at = now();
  return true;
end;
$$;
revoke all on function public.nexochek_update_payment_settings(jsonb, text, text, text, text, text, boolean, boolean, boolean) from public, anon;
grant execute on function public.nexochek_update_payment_settings(jsonb, text, text, text, text, text, boolean, boolean, boolean) to authenticated;

create or replace function public.nexochek_create_payment_order(
  p_plan_id text,
  p_provider text,
  p_payment_method text
)
returns public.payment_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_country text;
  v_price numeric;
  v_days integer;
  v_rate numeric;
  v_amount numeric;
  v_currency text;
  v_environment text;
  v_payment_settings public.payment_settings%rowtype;
  v_order public.payment_orders%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if not public.nexochek_is_active_session() then
    raise exception 'An active account session is required' using errcode = '42501';
  end if;
  if p_provider is null or p_provider not in ('ubii', 'binance', 'airtm')
    or p_payment_method is null then
    raise exception 'Unsupported payment provider or method' using errcode = '22023';
  end if;
  if (p_provider = 'ubii' and p_payment_method not in ('ubii_card', 'ubii_c2p'))
    or (p_provider = 'binance' and p_payment_method <> 'binance_usdt')
    or (p_provider = 'airtm' and p_payment_method <> 'airtm') then
    raise exception 'Payment method does not match provider' using errcode = '22023';
  end if;

  select coalesce(s.country, p.country) into v_country
  from public.profiles p
  left join public.user_settings s on s.user_id = p.id
  where p.id = v_user_id;
  if v_country is null or v_country not in ('VE', 'CO', 'PE') then
    raise exception 'Unsupported account country' using errcode = '22023';
  end if;
  if p_payment_method = 'ubii_c2p' and v_country <> 'VE' then
    raise exception 'Pago Móvil / C2P is only available in Venezuela' using errcode = '22023';
  end if;

  select price_usd, duration_days into v_price, v_days
  from public.plan_catalog
  where id = p_plan_id and is_active = true and duration_days in (30, 90, 365);
  if not found then
    raise exception 'Selected pass is not available' using errcode = 'P0002';
  end if;

  select * into v_payment_settings from public.payment_settings where singleton = true for share;
  if not found then
    raise exception 'Payment settings are not configured' using errcode = 'P0002';
  end if;
  if not v_payment_settings.sandbox_mode and (
    (p_provider = 'ubii' and not v_payment_settings.ubii_enabled)
    or (p_provider = 'binance' and not v_payment_settings.binance_enabled)
    or (p_provider = 'airtm' and not v_payment_settings.airtm_enabled)
  ) then
    raise exception 'Selected payment method is not enabled' using errcode = '42501';
  end if;

  v_rate := (v_payment_settings.fx_rates ->> v_country)::numeric;
  if v_rate is null or v_rate <= 0 then
    raise exception 'Payment FX rate is not configured' using errcode = '22023';
  end if;
  if p_payment_method = 'ubii_c2p' then
    v_currency := 'VES';
    v_amount := round(v_price * v_rate, 2);
  elsif p_payment_method = 'binance_usdt' then
    v_currency := 'USDT';
    v_amount := v_price;
  else
    v_currency := 'USD';
    v_amount := v_price;
  end if;
  v_environment := case when v_payment_settings.sandbox_mode then 'sandbox' else 'production' end;

  if (select count(*) from public.payment_orders o
      where o.user_id = v_user_id and o.status in ('pending', 'submitted') and o.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many open payment orders' using errcode = '54000';
  end if;

  insert into public.payment_orders (
    user_id, plan_id, pass_days, provider, payment_method, country, price_usd,
    amount_due, currency, fx_rate, environment
  ) values (
    v_user_id, p_plan_id, v_days, p_provider, p_payment_method, v_country, v_price,
    v_amount, v_currency, v_rate, v_environment
  ) returning * into v_order;
  return v_order;
end;
$$;
revoke all on function public.nexochek_create_payment_order(text, text, text) from public, anon;
grant execute on function public.nexochek_create_payment_order(text, text, text) to authenticated;

create or replace function public.nexochek_submit_payment_reference(
  p_order_id uuid,
  p_reference text,
  p_phone text default null
)
returns public.payment_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_order public.payment_orders%rowtype;
  v_phone_digits text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;
  if not public.nexochek_is_active_session() then
    raise exception 'An active account session is required' using errcode = '42501';
  end if;
  if p_reference is null or char_length(btrim(p_reference)) not between 3 and 160 then
    raise exception 'Payment reference must contain 3-160 characters' using errcode = '22023';
  end if;
  select * into v_order from public.payment_orders
  where id = p_order_id and user_id = v_user_id for update;
  if not found then
    raise exception 'Payment order not found' using errcode = 'P0002';
  end if;
  if v_order.provider not in ('ubii', 'airtm') then
    raise exception 'This order does not accept a manual payment reference' using errcode = '22023';
  end if;
  if v_order.status not in ('pending', 'submitted') or v_order.expires_at <= now() then
    raise exception 'Payment order is no longer open' using errcode = '55000';
  end if;
  if v_order.payment_method = 'ubii_c2p' then
    v_phone_digits := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
    if char_length(v_phone_digits) < 7 or char_length(v_phone_digits) > 16 then
      raise exception 'Enter the phone number used for Pago Móvil / C2P' using errcode = '22023';
    end if;
  else
    v_phone_digits := null;
  end if;
  update public.payment_orders set
    status = 'submitted',
    provider_reference = btrim(p_reference),
    phone_last4 = case when v_phone_digits is null then null else right(v_phone_digits, 4) end,
    updated_at = now()
  where id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;
revoke all on function public.nexochek_submit_payment_reference(uuid, text, text) from public, anon;
grant execute on function public.nexochek_submit_payment_reference(uuid, text, text) to authenticated;

create or replace function public.nexochek_confirm_payment_order(
  p_order_id uuid,
  p_provider text,
  p_amount numeric,
  p_currency text,
  p_provider_reference text,
  p_provider_event_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.payment_orders%rowtype;
  v_settings public.payment_settings%rowtype;
  v_profile public.profiles%rowtype;
  v_subscription_id uuid;
  v_subscription_end timestamptz;
  v_base_end timestamptz;
  v_new_end timestamptz;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Server role required' using errcode = '42501';
  end if;
  if p_order_id is null or p_provider is null or p_provider not in ('ubii', 'binance', 'airtm')
    or p_amount is null or p_currency is null
    or p_provider_reference is null or char_length(btrim(p_provider_reference)) not between 1 and 160
    or p_provider_event_id is null or char_length(btrim(p_provider_event_id)) not between 1 and 160 then
    raise exception 'Invalid payment confirmation payload' using errcode = '22023';
  end if;

  select * into v_order from public.payment_orders where id = p_order_id for update;
  if not found then
    raise exception 'Payment order not found' using errcode = 'P0002';
  end if;
  if v_order.status = 'approved' then
    return jsonb_build_object('approved', true, 'order_id', v_order.id, 'already_processed', true, 'subscription_id', v_order.credited_subscription_id);
  end if;
  if v_order.provider <> p_provider then
    raise exception 'Provider does not match payment order' using errcode = '42501';
  end if;
  if p_provider in ('airtm', 'ubii') and (
    v_order.status <> 'submitted'
    or v_order.provider_reference is null
    or v_order.provider_reference <> btrim(p_provider_reference)
  ) then
    raise exception 'Manual payment reference must be submitted and verified' using errcode = '42501';
  end if;
  if v_order.status not in ('pending', 'submitted') or v_order.expires_at <= v_now then
    raise exception 'Payment order is no longer open' using errcode = '55000';
  end if;
  if v_order.environment <> 'production' then
    raise exception 'Sandbox payments cannot activate passes' using errcode = '42501';
  end if;
  select * into v_settings from public.payment_settings where singleton = true for share;
  if not found or v_settings.sandbox_mode then
    raise exception 'Production payments are not enabled' using errcode = '42501';
  end if;
  if round(p_amount, 2) <> v_order.amount_due or upper(p_currency) <> v_order.currency then
    raise exception 'Confirmed amount or currency does not match the order' using errcode = '22023';
  end if;
  select * into v_profile from public.profiles where id = v_order.user_id for update;
  if not found then
    raise exception 'Profile is not ready' using errcode = 'P0002';
  end if;

  select s.id, s.ends_at into v_subscription_id, v_subscription_end
  from public.user_subscriptions s
  where s.user_id = v_order.user_id and s.status = 'active'
    and (s.ends_at is null or s.ends_at >= v_now)
  order by s.ends_at desc nulls first, s.created_at desc
  limit 1 for update;
  if v_subscription_id is not null then
    if v_subscription_end is null then
      v_new_end := null;
      update public.user_subscriptions set
        plan_id = v_order.plan_id,
        provider_reference = left(p_provider || ':' || btrim(p_provider_reference), 160),
        updated_at = v_now
      where id = v_subscription_id;
    else
      v_base_end := greatest(v_subscription_end, v_now);
      v_new_end := v_base_end + make_interval(days => v_order.pass_days);
      update public.user_subscriptions set
        plan_id = v_order.plan_id,
        ends_at = v_new_end,
        provider_reference = left(p_provider || ':' || btrim(p_provider_reference), 160),
        updated_at = v_now
      where id = v_subscription_id;
    end if;
  else
    v_base_end := greatest(
      v_now,
      coalesce(v_profile.trial_expires_at + make_interval(days => coalesce(v_profile.referral_bonus_days, 0)), v_now)
    );
    v_new_end := v_base_end + make_interval(days => v_order.pass_days);
    insert into public.user_subscriptions(user_id, plan_id, status, starts_at, ends_at, provider_reference)
    values (v_order.user_id, v_order.plan_id, 'active', v_now, v_new_end, left(p_provider || ':' || btrim(p_provider_reference), 160))
    returning id into v_subscription_id;
  end if;

  update public.profiles set plan_status = 'active' where id = v_order.user_id;
  update public.payment_orders set
    status = 'approved',
    provider_reference = btrim(p_provider_reference),
    provider_event_id = btrim(p_provider_event_id),
    paid_at = v_now,
    credited_subscription_id = v_subscription_id,
    updated_at = v_now
  where id = p_order_id;

  return jsonb_build_object('approved', true, 'order_id', p_order_id, 'already_processed', false, 'subscription_id', v_subscription_id, 'ends_at', v_new_end);
end;
$$;
revoke all on function public.nexochek_confirm_payment_order(uuid, text, numeric, text, text, text) from public, anon, authenticated;
grant execute on function public.nexochek_confirm_payment_order(uuid, text, numeric, text, text, text) to service_role;

-- Only trusted server processes can persist provider checkout links or fail an order.
create or replace function public.nexochek_store_payment_gateway_order(
  p_order_id uuid,
  p_user_id uuid,
  p_provider text,
  p_provider_reference text,
  p_gateway_metadata jsonb
)
returns public.payment_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved public.payment_orders%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Server role required' using errcode = '42501';
  end if;
  if p_order_id is null or p_user_id is null or p_provider is null or p_provider not in ('ubii', 'binance')
    or p_provider_reference is null or char_length(btrim(p_provider_reference)) not between 1 and 160
    or p_gateway_metadata is null or jsonb_typeof(p_gateway_metadata) <> 'object'
    or pg_column_size(p_gateway_metadata) > 12000 then
    raise exception 'Invalid provider checkout details' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_gateway_metadata) as keys(key_name)
    where keys.key_name not in ('checkout_url', 'prepay_id', 'qrcode_link', 'qr_content', 'sandbox')
  ) then
    raise exception 'Unsupported gateway metadata' using errcode = '22023';
  end if;
  if p_gateway_metadata ? 'checkout_url'
    and coalesce(p_gateway_metadata ->> 'checkout_url', '') !~* '^https://[^[:space:]]{1,480}$' then
    raise exception 'Checkout URL must use HTTPS' using errcode = '22023';
  end if;

  update public.payment_orders set
    provider_reference = btrim(p_provider_reference),
    gateway_metadata = p_gateway_metadata,
    updated_at = now()
  where id = p_order_id
    and user_id = p_user_id
    and provider = p_provider
    and environment = 'production'
    and status = 'pending'
    and expires_at > now()
  returning * into saved;
  if not found then
    raise exception 'Open production payment order not found' using errcode = 'P0002';
  end if;
  return saved;
end;
$$;
revoke all on function public.nexochek_store_payment_gateway_order(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.nexochek_store_payment_gateway_order(uuid, uuid, text, text, jsonb) to service_role;

create or replace function public.nexochek_fail_payment_order(p_order_id uuid, p_failure_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Server role required' using errcode = '42501';
  end if;
  if p_order_id is null or coalesce(p_failure_code, '') !~ '^[A-Z0-9_]{1,40}$' then
    raise exception 'Invalid payment failure payload' using errcode = '22023';
  end if;
  update public.payment_orders set
    status = 'declined',
    gateway_metadata = gateway_metadata || jsonb_build_object('failure_code', p_failure_code),
    updated_at = now()
  where id = p_order_id and status = 'pending' and environment = 'production';
  return found;
end;
$$;
revoke all on function public.nexochek_fail_payment_order(uuid, text) from public, anon, authenticated;
grant execute on function public.nexochek_fail_payment_order(uuid, text) to service_role;

create or replace function public.nexochek_touch_payment_order_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists payment_orders_touch_updated_at on public.payment_orders;
create trigger payment_orders_touch_updated_at before update on public.payment_orders
for each row execute function public.nexochek_touch_payment_order_updated_at();
