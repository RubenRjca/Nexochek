-- Keep the optional vehicle maintenance reserve synchronized with each user's settings.
alter table public.user_settings
  add column if not exists maintenance_reserve_mode text not null default 'off',
  add column if not exists maintenance_reserve_percent numeric(7, 2) not null default 0,
  add column if not exists maintenance_reserve_daily_amount numeric(16, 2) not null default 0;

alter table public.user_settings
  drop constraint if exists user_settings_maintenance_reserve_mode_check,
  drop constraint if exists user_settings_maintenance_reserve_percent_check,
  drop constraint if exists user_settings_maintenance_reserve_daily_amount_check;

alter table public.user_settings
  add constraint user_settings_maintenance_reserve_mode_check
    check (maintenance_reserve_mode in ('off', 'percentage', 'fixed')),
  add constraint user_settings_maintenance_reserve_percent_check
    check (maintenance_reserve_percent >= 0 and maintenance_reserve_percent <= 100),
  add constraint user_settings_maintenance_reserve_daily_amount_check
    check (maintenance_reserve_daily_amount >= 0);
