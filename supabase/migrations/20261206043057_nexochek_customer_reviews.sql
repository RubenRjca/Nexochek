create table if not exists public.customer_reviews (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null unique references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 80),
  rating smallint not null check (rating between 1 and 5),
  content text not null check (char_length(content) between 20 and 500),
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists customer_reviews_created_at_idx
  on public.customer_reviews (created_at desc);

alter table public.customer_reviews enable row level security;
revoke all on table public.customer_reviews from public, anon, authenticated;
comment on table public.customer_reviews is
  'Public customer feedback; writes are validated through an authenticated RPC and only safe fields are returned publicly.';

create or replace function public.nexochek_customer_review_content_error(p_content text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $function$
declare
  v_content text := btrim(regexp_replace(coalesce(p_content, ''), '[[:space:]]+', ' ', 'g'));
  v_normalized text;
begin
  if char_length(v_content) < 20 or char_length(v_content) > 500 then
    return 'La reseña debe tener entre 20 y 500 caracteres.';
  end if;
  if v_content !~ '[[:alpha:]]' then
    return 'Cuéntanos tu experiencia con palabras.';
  end if;
  if v_content ~* '(https?://|www\.)|[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}' then
    return 'No incluyas enlaces ni direcciones de correo en la reseña.';
  end if;
  if char_length(regexp_replace(v_content, '[^0-9]', '', 'g')) >= 8 then
    return 'No incluyas números de teléfono ni otros datos personales.';
  end if;
  if v_content ~* '(^|[^[:alpha:]])coño([^[:alpha:]]|$)' then
    return 'La reseña no puede contener groserías ni insultos.';
  end if;

  v_normalized := btrim(regexp_replace(
    translate(lower(v_content), 'áéíóúüñ013457@$!', 'aeiouunoieastasi'),
    '[^a-z0-9]+', ' ', 'g'
  ));
  if v_normalized ~ '(^| )(puta|puto|putas|putos|mierda|cagada|cagar|joder|jodido|jodida|cabron|cabrona|cabrones|pendejo|pendeja|pendejos|pendejas|culero|culera|verga|vergazo|chingada|chingar|chingado|hijueputa|hijueputas|malparido|malparida|malparidos|gonorrea|marica|maricon|mamahuevo|mamaguevo|mamagueva|imbecil|imbeciles|idiota|idiotas|estupido|estupida|estupidos|estupidas|tarado|tarada|zorra|perra|fuck|fucking|fucked|shit|bullshit|bitch|bitches|asshole|assholes|bastard|bastards|moron|morons|idiot|idiots|stupid|dumbass|dick|dickhead|cock|cunt|whore|slut|motherfucker|nigger|faggot|retard|retarded)( |$)' then
    return 'La reseña no puede contener groserías ni insultos.';
  end if;
  if v_content ~ '([[:alnum:]])\1{7,}' then
    return 'Revisa el texto: evita repeticiones y comparte una experiencia clara.';
  end if;
  return null;
end;
$function$;

revoke all on function public.nexochek_customer_review_content_error(text) from public, anon, authenticated;

create or replace function public.nexochek_validate_customer_review()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
  v_error text;
begin
  if auth.uid() is not null and new.author_id is distinct from auth.uid() then
    raise exception 'La reseña debe pertenecer a la cuenta conectada.' using errcode = '42501';
  end if;
  if new.rating is null or new.rating < 1 or new.rating > 5 then
    raise exception 'Elige una calificación de una a cinco estrellas.' using errcode = '22023';
  end if;
  v_error := public.nexochek_customer_review_content_error(new.content);
  if v_error is not null then
    raise exception using errcode = '22023', message = v_error;
  end if;
  new.content := btrim(regexp_replace(new.content, '[[:space:]]+', ' ', 'g'));
  return new;
end;
$function$;

revoke all on function public.nexochek_validate_customer_review() from public, anon, authenticated;
drop trigger if exists customer_reviews_validate on public.customer_reviews;
create trigger customer_reviews_validate
  before insert or update on public.customer_reviews
  for each row execute function public.nexochek_validate_customer_review();

create or replace function public.nexochek_submit_customer_review(p_rating smallint, p_content text)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_confirmed boolean;
  v_full_name text;
  v_username text;
  v_safe_name text;
  v_given_name text;
  v_family_name text;
  v_error text;
  v_review_id uuid;
begin
  if v_user_id is null then
    raise exception 'Inicia sesión con una cuenta registrada para enviar una reseña.' using errcode = '42501';
  end if;

  select (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
    into v_confirmed
    from auth.users u
    where u.id = v_user_id and u.deleted_at is null;
  if coalesce(v_confirmed, false) is not true then
    raise exception 'Verifica tu cuenta antes de compartir una reseña.' using errcode = '42501';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Elige una calificación de una a cinco estrellas.' using errcode = '22023';
  end if;
  v_error := public.nexochek_customer_review_content_error(p_content);
  if v_error is not null then
    raise exception using errcode = '22023', message = v_error;
  end if;

  select p.full_name, p.username
    into v_full_name, v_username
    from public.profiles p
    where p.id = v_user_id;
  if not found then
    raise exception 'No encontramos el perfil asociado a esta cuenta.' using errcode = '42501';
  end if;

  v_safe_name := btrim(regexp_replace(
    coalesce(nullif(v_full_name, ''), nullif(v_username, ''), 'Cliente NexoCheck'),
    '[^[:alpha:] .''-]', '', 'g'
  ));
  v_safe_name := btrim(regexp_replace(v_safe_name, '[[:space:]]+', ' ', 'g'));
  if v_safe_name = '' then
    v_safe_name := 'Cliente NexoCheck';
  end if;
  v_given_name := split_part(v_safe_name, ' ', 1);
  v_family_name := split_part(v_safe_name, ' ', 2);
  v_safe_name := case when v_family_name <> ''
    then v_given_name || ' ' || upper(left(v_family_name, 1)) || '.'
    else v_given_name
  end;

  insert into public.customer_reviews (author_id, author_name, rating, content)
    values (v_user_id, left(v_safe_name, 80), p_rating, btrim(regexp_replace(p_content, '[[:space:]]+', ' ', 'g')))
    returning id into v_review_id;
  return v_review_id;
exception
  when unique_violation then
    raise exception 'Esta cuenta ya compartió una reseña.' using errcode = '23505';
end;
$function$;

revoke all on function public.nexochek_submit_customer_review(smallint, text) from public, anon, service_role;
grant execute on function public.nexochek_submit_customer_review(smallint, text) to authenticated;

create or replace function public.nexochek_list_customer_reviews()
returns table (id uuid, author_name text, rating smallint, content text, created_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select r.id, r.author_name, r.rating, r.content, r.created_at
  from public.customer_reviews r
  order by r.created_at desc
  limit 60;
$function$;

revoke all on function public.nexochek_list_customer_reviews() from public;
grant execute on function public.nexochek_list_customer_reviews() to anon, authenticated;

create or replace function public.nexochek_has_submitted_customer_review()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select auth.uid() is not null
    and exists (select 1 from public.customer_reviews r where r.author_id = auth.uid());
$function$;

revoke all on function public.nexochek_has_submitted_customer_review() from public, anon;
grant execute on function public.nexochek_has_submitted_customer_review() to authenticated;
