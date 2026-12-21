-- 노래 추천의 장르를 폴더 구조에서 고르게 한다: 장르 이름 대신 폴더 번호를 받고,
-- 장르 글자는 폴더의 이름 길(예: "록 - 얼터너티브")로 서버가 채운다.
-- 먼저 올라가 있던 화면(장르 이름을 보내는 add_song)도 새 화면이 게시될 때까지 계속 되도록, 이 함수는 새로 더하기만 한다.
alter table public.songs drop constraint songs_genre_check;
alter table public.songs add constraint songs_genre_check check (char_length(genre) <= 80);

create function public.add_song(
  p_url text, p_provider text, p_title text, p_artist text, p_folder_id bigint,
  p_tags text[], p_thumb text, p_who text, p_note text
) returns public.songs language plpgsql security definer set search_path = '' as $$
declare
  hdrs json := coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json);
  ip text := coalesce(nullif(hdrs ->> 'cf-connecting-ip', ''), nullif(btrim(split_part(coalesce(hdrs ->> 'x-forwarded-for', ''), ',', 1)), ''), 'local');
  rl public.rate_limit;
  label text := '';
  tag_list text[];
  v_thumb text := coalesce(p_thumb, '');
  new_song public.songs;
begin
  if p_url is null or char_length(p_url) > 500 or p_url !~* '^https?://' then raise exception '노래 링크를 확인해 주세요'; end if;
  if coalesce(p_provider, '') not in ('youtube', 'spotify', 'soundcloud', 'apple', 'audio', 'link') then raise exception '노래 링크를 확인해 주세요'; end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 100 then raise exception '제목을 적어 주세요'; end if;
  if v_thumb !~* '^https://([a-z0-9-]+\.)*(spotifycdn\.com|scdn\.co|sndcdn\.com|ytimg\.com|mzstatic\.com)/' or char_length(v_thumb) > 500 then v_thumb := ''; end if;

  -- 장르 = 폴더. 폴더가 하나라도 있으면 꼭 골라야 하고, 고른 폴더는 있어야 한다.
  if p_folder_id is null then
    if exists (select 1 from public.folders) then raise exception '장르를 골라 주세요'; end if;
  else
    with recursive up as (
      select id, parent_id, name, 1 as depth from public.folders where id = p_folder_id
      union all
      select f.id, f.parent_id, f.name, up.depth + 1 from public.folders f join up on f.id = up.parent_id where up.depth < 10
    ) select string_agg(name, ' - ' order by depth desc) into label from up;
    if label is null then raise exception '고른 장르가 없어졌어요. 새로고침해 주세요'; end if;
  end if;

  delete from public.rate_limit where window_start < now() - interval '1 day';
  insert into public.rate_limit as r (key, count, window_start) values ('song:' || md5(ip), 1, now())
  on conflict (key) do update set
    count = case when r.window_start <= now() - interval '10 minutes' then 1 else r.count + 1 end,
    window_start = case when r.window_start <= now() - interval '10 minutes' then now() else r.window_start end
  returning * into rl;
  if rl.count > 60 or (select count(*) from public.songs where created_at > now() - interval '1 hour') > 300 then
    raise exception '잠시 뒤 다시 보내 주세요';
  end if;

  select coalesce(array_agg(t order by first_pos), '{}') into tag_list from (
    select t, min(o) as first_pos from (
      select left(btrim(regexp_replace(x, '^#+', '')), 20) as t, o from unnest(coalesce(p_tags, '{}')) with ordinality as u (x, o)
    ) a where t <> '' group by t order by min(o) limit 8
  ) b;

  begin
    insert into public.songs (url, provider, title, artist, genre, tags, folder_id, thumb, who, note)
    values (p_url, p_provider, btrim(p_title), left(btrim(coalesce(p_artist, '')), 60), left(label, 80), tag_list, p_folder_id,
            case when p_provider = 'youtube' then '' else v_thumb end, left(btrim(coalesce(p_who, '')), 20), left(btrim(coalesce(p_note, '')), 80))
    returning * into new_song;
  exception when unique_violation then
    raise exception '이미 추천된 노래예요';
  end;
  return new_song;
end $$;

revoke execute on function public.add_song(text, text, text, text, bigint, text[], text, text, text) from public;
grant execute on function public.add_song(text, text, text, text, bigint, text[], text, text, text) to anon, authenticated;
