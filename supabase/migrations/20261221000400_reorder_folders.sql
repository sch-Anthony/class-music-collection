-- 폴더 표시 순서 바꾸기(관리자만). 같은 바깥 폴더 안의 폴더들을 새 순서대로 받아서 순서 번호를 다시 매긴다.
-- 한 번에 처리해서 중간에 순서가 뒤섞여 보이지 않는다. 그 바깥 폴더 안의 폴더가 빠짐없이 들어 있어야 한다.
create function public.reorder_folders(p_ids bigint[]) returns void language plpgsql security definer set search_path = '' as $$
declare
  n int := coalesce(cardinality(p_ids), 0);
  parents int;
  siblings int;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then raise exception '관리자 로그인이 풀렸어요. 다시 로그인해 주세요'; end if;
  if n = 0 or n <> (select count(distinct x) from unnest(p_ids) as x) then raise exception '폴더 순서를 확인해 주세요'; end if;
  select count(distinct coalesce(parent_id, 0)) into parents from public.folders where id = any (p_ids);
  select count(*) into siblings from public.folders f where coalesce(f.parent_id, 0) = (select coalesce(parent_id, 0) from public.folders where id = p_ids[1]);
  if (select count(*) from public.folders where id = any (p_ids)) <> n or parents <> 1 or siblings <> n then
    raise exception '폴더가 바뀌었어요. 새로고침한 뒤 다시 해 주세요';
  end if;
  update public.folders f set sort = o.ord from unnest(p_ids) with ordinality as o (id, ord) where f.id = o.id;
end $$;

revoke execute on function public.reorder_folders(bigint[]) from public, anon;
grant execute on function public.reorder_folders(bigint[]) to authenticated;
