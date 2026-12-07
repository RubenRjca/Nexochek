-- Keep current rows and RLS policies intact while allowing the new local payment rails
-- and USD as an optional account/reporting currency.
alter table public.profiles drop constraint if exists profiles_currency_check;
alter table public.profiles add constraint profiles_currency_check
  check (currency = any (array['VES', 'COP', 'PEN', 'USD']::text[]));

alter table public.user_settings drop constraint if exists user_settings_currency_check;
alter table public.user_settings add constraint user_settings_currency_check
  check (currency = any (array['VES', 'COP', 'PEN', 'USD']::text[]));

alter table public.goals drop constraint if exists goals_currency_check;
alter table public.goals add constraint goals_currency_check
  check (currency = any (array['VES', 'COP', 'PEN', 'USD']::text[]));

alter table public.movements drop constraint if exists movements_payment_method_check;
alter table public.movements add constraint movements_payment_method_check
  check (payment_method = any (array[
    'cash', 'transfer', 'digital', 'delivery',
    'mobile_payment', 'zelle', 'binance', 'zinli',
    'nequi', 'daviplata', 'transfiya_breb',
    'yape', 'plin', 'card_pos'
  ]::text[]));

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
  if p_payment_method is null or p_payment_method not in (
    'cash', 'transfer', 'digital', 'delivery',
    'mobile_payment', 'zelle', 'binance', 'zinli',
    'nequi', 'daviplata', 'transfiya_breb',
    'yape', 'plin', 'card_pos'
  ) then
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
