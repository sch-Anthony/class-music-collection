-- 우리반 노래추천: 폴더, 노래, 추천 함수. 누구나 읽고 추천할 수 있고, 고치고 지우는 것은 관리자(로그인한 계정)만 한다.

-- 폴더: parent_id 가 비면 맨 위 폴더
create table public.folders (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 30),
  parent_id bigint references public.folders (id) on delete set null,
  sort integer not null default 0
);

-- 노래: folder_id 가 비면 폴더 없이 "전체"에만 보인다
create table public.songs (
  id bigint generated always as identity primary key,
  url text not null unique check (char_length(url) <= 500 and url ~* '^https?://'),
  provider text not null default 'link' check (provider in ('youtube', 'spotify', 'soundcloud', 'apple', 'audio', 'link')),
  title text not null check (char_length(title) between 1 and 100),
  artist text not null default '' check (char_length(artist) <= 60),
  genre text not null default '' check (char_length(genre) <= 20),
  tags text[] not null default '{}' check (cardinality(tags) <= 8),
  folder_id bigint references public.folders (id) on delete set null,
  thumb text not null default '' check (thumb = '' or thumb ~* '^https://'),
  who text not null default '' check (char_length(who) <= 20),
  note text not null default '' check (char_length(note) <= 80),
  created_at timestamptz not null default now()
);
create index songs_folder on public.songs (folder_id);

-- 도배 막기용 기록: 화면에서는 읽을 수 없다(정책 없음)
create table public.rate_limit (
  key text primary key,
  count integer not null,
  window_start timestamptz not null
);

-- 새 폴더는 맨 뒤에 놓는다
create function public.folders_set_sort() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.sort = 0 then new.sort := coalesce((select max(sort) from public.folders), 0) + 1; end if;
  return new;
end $$;
create trigger folders_sort before insert on public.folders for each row execute function public.folders_set_sort();

-- 폴더를 자기 안으로 옮길 수 없다
create function public.folders_no_cycle() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null and (
    new.parent_id = new.id or exists (
      with recursive up as (
        select id, parent_id from public.folders where id = new.parent_id
        union
        select f.id, f.parent_id from public.folders f join up on f.id = up.parent_id
      ) select 1 from up where id = new.id
    )
  ) then
    raise exception '폴더를 자기 안으로는 옮길 수 없어요';
  end if;
  return new;
end $$;
create trigger folders_cycle before update of parent_id on public.folders for each row execute function public.folders_no_cycle();

-- 폴더를 지우면 안의 폴더와 노래는 바로 위 폴더로 올라간다(노래는 지워지지 않는다)
create function public.folders_move_up() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.songs set folder_id = old.parent_id where folder_id = old.id;
  update public.folders set parent_id = old.parent_id where parent_id = old.id;
  return old;
end $$;
create trigger folders_up before delete on public.folders for each row execute function public.folders_move_up();

revoke execute on function public.folders_set_sort(), public.folders_no_cycle(), public.folders_move_up() from public, anon, authenticated;

-- 처음 열릴 때 보이는 장르 폴더(관리자가 지워도 다시 생기지 않는다)
insert into public.folders (name, sort)
select g, i from unnest(array['K-POP', '팝', '힙합', 'R&B', '발라드', '록', '인디', '일렉트로닉', '재즈', '클래식', 'OST', '기타']) with ordinality as t (g, i);

-- 읽기는 누구나, 쓰기는 관리자(app_metadata.role = admin 인 로그인 계정)만
alter table public.songs enable row level security;
alter table public.folders enable row level security;
alter table public.rate_limit enable row level security;

create policy "노래 누구나 보기" on public.songs for select to anon, authenticated using (true);
create policy "노래 관리자 수정" on public.songs for update to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "노래 관리자 삭제" on public.songs for delete to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "폴더 누구나 보기" on public.folders for select to anon, authenticated using (true);
create policy "폴더 관리자 만들기" on public.folders for insert to authenticated
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "폴더 관리자 수정" on public.folders for update to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "폴더 관리자 삭제" on public.folders for delete to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke all on public.songs, public.folders, public.rate_limit from anon, authenticated;
grant select on public.songs, public.folders to anon, authenticated;
grant update, delete on public.songs to authenticated;
grant insert, update, delete on public.folders to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- 노래 추천(누구나): 화면이 직접 표에 쓰지 못하고 이 함수로만 올린다. 값을 검사하고, 같은 곳에서 너무 자주 보내면 막는다.
-- 장르 목록은 src/lib/songs.ts 의 GENRES 와 같게 맞춘다.
create function public.add_song(
  p_url text, p_provider text, p_title text, p_artist text, p_genre text,
  p_tags text[], p_thumb text, p_who text, p_note text
) returns public.songs language plpgsql security definer set search_path = '' as $$
declare
  hdrs json := coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json);
  ip text := coalesce(nullif(hdrs ->> 'cf-connecting-ip', ''), nullif(btrim(split_part(coalesce(hdrs ->> 'x-forwarded-for', ''), ',', 1)), ''), 'local');
  rl public.rate_limit;
  fid bigint;
  tag_list text[];
  v_thumb text := coalesce(p_thumb, '');
  new_song public.songs;
begin
  if p_url is null or char_length(p_url) > 500 or p_url !~* '^https?://' then raise exception '노래 링크를 확인해 주세요'; end if;
  if coalesce(p_provider, '') not in ('youtube', 'spotify', 'soundcloud', 'apple', 'audio', 'link') then raise exception '노래 링크를 확인해 주세요'; end if;
  if coalesce(p_genre, '') <> all (array['K-POP', '팝', '힙합', 'R&B', '발라드', '록', '인디', '일렉트로닉', '재즈', '클래식', 'OST', '기타']) then raise exception '장르를 골라 주세요'; end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 100 then raise exception '제목을 적어 주세요'; end if;
  -- 표지는 알려진 음악 사이트의 이미지 주소만 받는다
  if v_thumb !~* '^https://([a-z0-9-]+\.)*(spotifycdn\.com|scdn\.co|sndcdn\.com|ytimg\.com|mzstatic\.com)/' or char_length(v_thumb) > 500 then v_thumb := ''; end if;

  -- 한 반이 같은 공유기를 쓰므로 한도는 넉넉하게: 10분에 60번
  delete from public.rate_limit where window_start < now() - interval '1 day';
  insert into public.rate_limit as r (key, count, window_start) values ('song:' || md5(ip), 1, now())
  on conflict (key) do update set
    count = case when r.window_start <= now() - interval '10 minutes' then 1 else r.count + 1 end,
    window_start = case when r.window_start <= now() - interval '10 minutes' then now() else r.window_start end
  returning * into rl;
  if rl.count > 60 or (select count(*) from public.songs where created_at > now() - interval '1 hour') > 300 then
    raise exception '잠시 뒤 다시 보내 주세요';
  end if;

  -- 태그: 앞의 #은 떼고, 중복은 빼고, 여덟 개까지
  select coalesce(array_agg(t order by first_pos), '{}') into tag_list from (
    select t, min(o) as first_pos from (
      select left(btrim(regexp_replace(x, '^#+', '')), 20) as t, o from unnest(coalesce(p_tags, '{}')) with ordinality as u (x, o)
    ) a where t <> '' group by t order by min(o) limit 8
  ) b;

  -- 같은 이름의 폴더가 있으면 거기에 넣고, 없으면 폴더 없이 "전체"에만 둔다
  select id into fid from public.folders where lower(name) = lower(p_genre) order by id limit 1;

  begin
    insert into public.songs (url, provider, title, artist, genre, tags, folder_id, thumb, who, note)
    values (p_url, p_provider, btrim(p_title), left(btrim(coalesce(p_artist, '')), 60), p_genre, tag_list, fid,
            case when p_provider = 'youtube' then '' else v_thumb end, left(btrim(coalesce(p_who, '')), 20), left(btrim(coalesce(p_note, '')), 80))
    returning * into new_song;
  exception when unique_violation then
    raise exception '이미 추천된 노래예요';
  end;
  return new_song;
end $$;

revoke execute on function public.add_song(text, text, text, text, text, text[], text, text, text) from public;
grant execute on function public.add_song(text, text, text, text, text, text[], text, text, text) to anon, authenticated;
