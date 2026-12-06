create or replace function public.nexochek_customer_review_content_error(p_content text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $function$
declare
  v_content text := btrim(regexp_replace(coalesce(p_content, ''), '[[:space:]]+', ' ', 'g'));
  v_lower_content text := lower(v_content);
  v_normalized text;
begin
  if char_length(v_content) < 20 or char_length(v_content) > 500 then
    return 'La reseña debe tener entre 20 y 500 caracteres.';
  end if;
  if v_content !~ '[[:alpha:]]' then
    return 'Cuéntanos tu experiencia con palabras.';
  end if;
  if position('http://' in v_lower_content) > 0
    or position('https://' in v_lower_content) > 0
    or position('www.' in v_lower_content) > 0
    or position('@' in v_content) > 0
    or v_lower_content ~ '[[:alnum:]-]+[.](com|net|org|io|app|co)([[:space:]]|/|$)' then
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
  if v_normalized ~ '(^| )(puta|puto|putas|putos|mierda|cagada|cagar|joder|jodido|jodida|cabron|cabrona|cabrones|pendejo|pendeja|pendejos|pendejas|culero|culera|verga|vergazo|chingada|chingar|chingado|hijueputa|hijueputas|malparido|malparida|malparidos|gonorrea|marica|marico|maricon|mamahuevo|mamaguevo|mamagueva|imbecil|imbeciles|idiota|idiotas|estupido|estupida|estupidos|estupidas|tarado|tarada|zorra|perra|huevon|huevona|huevones|weon|weona|gilipollas|pelotudo|boludo|fuck|fucking|fucked|shit|bullshit|bitch|bitches|asshole|assholes|bastard|bastards|moron|morons|idiot|idiots|stupid|dumbass|dick|dickhead|cock|cunt|whore|slut|motherfucker|nigger|faggot|retard|retarded)( |$)' then
    return 'La reseña no puede contener groserías ni insultos.';
  end if;
  if v_content ~ ('([[:alnum:]])' || chr(92) || '1{7,}') then
    return 'Revisa el texto: evita repeticiones y comparte una experiencia clara.';
  end if;
  return null;
end;
$function$;
