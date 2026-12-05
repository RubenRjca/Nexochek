alter table public.user_settings
  add column if not exists sound_on_register boolean,
  add column if not exists confirmation_sound text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.user_settings'::regclass
      and conname = 'user_settings_confirmation_sound_check'
  ) then
    alter table public.user_settings
      add constraint user_settings_confirmation_sound_check
      check (
        confirmation_sound is null
        or confirmation_sound in ('default', 'clean-pulse', 'double-tap', 'light-chord', 'playful-spark')
      );
  end if;
end;
$$;
