alter table public.user_settings
  alter column sound_on_register set default false,
  alter column confirmation_sound set default 'default';

alter table public.user_settings
  drop constraint if exists user_settings_confirmation_sound_check;

update public.user_settings
set confirmation_sound = case
  when confirmation_sound is null then 'default'
  when confirmation_sound = 'clean-pulse' then 'electronic'
  when confirmation_sound = 'double-tap' then 'funny'
  when confirmation_sound = 'light-chord' then 'nature'
  when confirmation_sound = 'playful-spark' then 'funny'
  else confirmation_sound
end
where confirmation_sound is null
  or confirmation_sound in ('clean-pulse', 'double-tap', 'light-chord', 'playful-spark');

alter table public.user_settings
  add constraint user_settings_confirmation_sound_check
  check (
    confirmation_sound is null
    or confirmation_sound in ('default', 'cash-register', 'electronic', 'funny', 'nature', 'lightning')
  );
