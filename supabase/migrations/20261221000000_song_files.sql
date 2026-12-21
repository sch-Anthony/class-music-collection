-- 노래 파일 올리기: 누구나 올릴 수 있고(오디오만, 20MB 이하), 지우는 것은 관리자만 한다.
-- 파일은 누구나 주소로 들을 수 있는 공개 보관함(song-files)에 둔다.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('song-files', 'song-files', true, 20971520,
        array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/flac'])
on conflict (id) do nothing;

-- 올리기 한도: 같은 곳에서 10분에 20개, 전체로 한 시간에 60개, 보관함 전체 600MB 까지.
-- 정책 안에서 불리므로 화면 쪽 사용자(anon)도 실행할 수 있어야 하지만, 하는 일은 한도 확인뿐이다.
create function public.can_upload_song_file() returns boolean language plpgsql security definer set search_path = '' as $$
declare
  hdrs json := coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json);
  ip text := coalesce(nullif(hdrs ->> 'cf-connecting-ip', ''), nullif(btrim(split_part(coalesce(hdrs ->> 'x-forwarded-for', ''), ',', 1)), ''), 'local');
  rl public.rate_limit;
begin
  insert into public.rate_limit as r (key, count, window_start) values ('file:' || md5(ip), 1, now())
  on conflict (key) do update set
    count = case when r.window_start <= now() - interval '10 minutes' then 1 else r.count + 1 end,
    window_start = case when r.window_start <= now() - interval '10 minutes' then now() else r.window_start end
  returning * into rl;
  if rl.count > 20 then return false; end if;
  if (select count(*) from storage.objects where bucket_id = 'song-files' and created_at > now() - interval '1 hour') >= 60 then return false; end if;
  if coalesce((select sum((metadata ->> 'size')::bigint) from storage.objects where bucket_id = 'song-files'), 0) >= 600 * 1024 * 1024 then return false; end if;
  return true;
end $$;
revoke execute on function public.can_upload_song_file() from public;
grant execute on function public.can_upload_song_file() to anon, authenticated;

-- 파일 이름은 화면이 만든 무작위 이름(uuid.확장자)만 받는다
create policy "노래 파일 누구나 올리기" on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'song-files'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$'
    and public.can_upload_song_file()
  );

create policy "노래 파일 관리자 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'song-files' and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
