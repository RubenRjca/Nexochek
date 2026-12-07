-- Make USD the database-level default for new accounts. The app still supports
-- local currencies; these defaults only apply when a profile has no preference.
alter table public.profiles alter column currency set default 'USD';
alter table public.user_settings alter column currency set default 'USD';
alter table public.user_settings alter column exchange_rate set default 1;
alter table public.user_settings alter column daily_goal set default 180;
alter table public.user_settings alter column weekly_goal set default 1260;
alter table public.user_settings alter column week_cycle_days set default 7;
alter table public.goals alter column currency set default 'USD';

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
  selected_country := case
    when new.raw_user_meta_data ->> 'country' in ('VE', 'CO', 'PE') then new.raw_user_meta_data ->> 'country'
    else 'VE'
  end;
  selected_currency := case
    when new.raw_user_meta_data ->> 'currency' in ('VES', 'COP', 'PEN', 'USD') then new.raw_user_meta_data ->> 'currency'
    else 'USD'
  end;
  selected_rate := case selected_currency
    when 'VES' then 935.4819
    when 'COP' then 3523.12
    when 'PEN' then 3.474
    else 1
  end;
  selected_name := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), nullif(split_part(coalesce(new.email, new.phone, 'Mi cuenta'), '@', 1), ''), 'Mi cuenta'), 120);

  insert into public.profiles (id, full_name, phone, country, currency)
  values (new.id, selected_name, new.phone, selected_country, selected_currency)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id, country, currency, exchange_rate, daily_goal, weekly_goal, week_cycle_days, platforms)
  values (new.id, selected_country, selected_currency, selected_rate, 180, 1260, 7,
    '[{"id":"viajes","name":"Viajes","color":"#3978ff","commission":12,"cutoffDay":0,"badge":"↗"},{"id":"delivery","name":"Delivery","color":"#f27b4c","commission":10,"cutoffDay":0,"badge":"✦"},{"id":"particular","name":"Particular","color":"#34a788","commission":0,"cutoffDay":0,"badge":"✳"}]'::jsonb)
  on conflict (user_id) do nothing;

  insert into public.goals (user_id, period, amount, currency)
  values (new.id, 'daily', 180, selected_currency), (new.id, 'weekly', 1260, selected_currency)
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
