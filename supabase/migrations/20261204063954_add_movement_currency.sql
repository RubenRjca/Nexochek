-- Preserve the currency in which each movement was entered so USD and cross-country
-- reporting never reinterpret old local-currency amounts as a different currency.
alter table public.movements add column if not exists currency text;

update public.movements m
set currency = coalesce(
  case when us.currency in ('VES', 'COP', 'PEN') then us.currency end,
  case when p.currency in ('VES', 'COP', 'PEN') then p.currency end,
  case when us.currency = 'USD' and m.exchange_rate = 1 then 'USD' end,
  case when p.currency = 'USD' and m.exchange_rate = 1 then 'USD' end,
  case coalesce(us.country, p.country, 'VE')
    when 'CO' then 'COP'
    when 'PE' then 'PEN'
    else 'VES'
  end
)
from public.profiles p
left join public.user_settings us on us.user_id = p.id
where m.user_id = p.id and m.currency is null;

-- Retain a safe fallback for any legacy row without an associated profile.
update public.movements set currency = 'VES' where currency is null;
alter table public.movements alter column currency set default 'VES';
alter table public.movements alter column currency set not null;
alter table public.movements drop constraint if exists movements_currency_check;
alter table public.movements add constraint movements_currency_check
  check (currency = any (array['VES', 'COP', 'PEN', 'USD']::text[]));

-- Replace the 12-argument RPC with a currency-aware version. The final argument has a
-- default so already-open clients that still send the old named argument set continue
-- to work; their currency is derived from the current account settings.
drop function if exists public.nexochek_save_movement(
  uuid, text, numeric, numeric, text, text, text, numeric, text, numeric, numeric, timestamptz
);

create function public.nexochek_save_movement(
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
  p_created_at timestamptz,
  p_currency text default null
)
returns public.movements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_created_at timestamptz := coalesce(p_created_at, now());
  v_currency text;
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
  if p_currency is not null and p_currency not in ('VES', 'COP', 'PEN', 'USD') then
    raise exception 'Invalid movement currency' using errcode = '22023';
  end if;

  select coalesce(
    p_currency,
    (select settings.currency from public.user_settings as settings where settings.user_id = v_user_id),
    (select profile.currency from public.profiles as profile where profile.id = v_user_id),
    'VES'
  ) into v_currency;
  if v_currency not in ('VES', 'COP', 'PEN', 'USD') then
    raise exception 'Invalid movement currency' using errcode = '22023';
  end if;
  if v_currency = 'USD' and p_exchange_rate <> 1 then
    raise exception 'USD movements must use a 1:1 reference rate' using errcode = '22023';
  end if;
  if v_created_at > now() + interval '5 minutes' then
    raise exception 'Movement date cannot be in the future' using errcode = '22023';
  end if;

  insert into public.movements (
    id, user_id, kind, amount, tip_amount, platform_key, payment_method,
    category, kilometers, note, commission_rate, exchange_rate, created_at, currency
  ) values (
    p_id, v_user_id, p_kind, p_amount, p_tip_amount, btrim(p_platform_key), p_payment_method,
    nullif(btrim(coalesce(p_category, '')), ''), p_kilometers, nullif(btrim(coalesce(p_note, '')), ''),
    p_commission_rate, p_exchange_rate, v_created_at, v_currency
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
    created_at = excluded.created_at,
    currency = excluded.currency
  where public.movements.user_id = v_user_id
  returning * into saved;

  if not found then
    raise exception 'Movement does not belong to the authenticated user' using errcode = '42501';
  end if;
  return saved;
end;
$$;

revoke all on function public.nexochek_save_movement(
  uuid, text, numeric, numeric, text, text, text, numeric, text, numeric, numeric, timestamptz, text
) from public, anon;
grant execute on function public.nexochek_save_movement(
  uuid, text, numeric, numeric, text, text, text, numeric, text, numeric, numeric, timestamptz, text
) to authenticated;
