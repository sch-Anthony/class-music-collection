-- 관리자가 노래를 지울 때 보관함의 파일도 같이 지우려면, 그 파일이 보여야 한다(지우기 정책은 대상 파일을 먼저 찾는다).
-- 듣는 일은 공개 주소로 되므로 이 정책과 상관없고, 일반 방문자에게는 목록이 열리지 않는다.
create policy "노래 파일 관리자 보기" on storage.objects for select to authenticated
  using (bucket_id = 'song-files' and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
