-- Preserve a user's explicit exchange-rate correction without replacing it
-- during the next daily refresh of the official local cache.
alter table public.user_settings
  add column if not exists exchange_rate_manual boolean not null default false;
