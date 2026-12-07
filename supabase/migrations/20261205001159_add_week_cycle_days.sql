-- Keep the configurable work-cycle length alongside each user's goal settings.
alter table public.user_settings
  add column if not exists week_cycle_days smallint not null default 7;

alter table public.user_settings
  drop constraint if exists user_settings_week_cycle_days_check;

alter table public.user_settings
  add constraint user_settings_week_cycle_days_check
  check (week_cycle_days between 1 and 31);

-- Older releases stored daily and weekly goals independently. Infer the nearest
-- cycle length from those saved values and keep the prior weekly target intact.
with inferred_cycles as (
  select
    user_id,
    least(31, greatest(1, round(weekly_goal / daily_goal)::integer)) as cycle_days,
    weekly_goal
  from public.user_settings
  where daily_goal > 0 and weekly_goal > 0
)
update public.user_settings as settings
set
  week_cycle_days = inferred.cycle_days,
  daily_goal = round(inferred.weekly_goal / inferred.cycle_days, 2),
  weekly_goal = round(round(inferred.weekly_goal / inferred.cycle_days, 2) * inferred.cycle_days, 2)
from inferred_cycles as inferred
where settings.user_id = inferred.user_id;
