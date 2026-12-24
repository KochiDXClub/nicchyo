-- 投稿ごとの閲覧数（get_view_counts）の読み先を、ID なしの日ごとの件数（content_view_daily）に替える（#1069 判断 G）。
--
-- 同じ PR で、閲覧の記録（/api/stories/[id]/views）も increment_content_view に替える。
-- 旧表 content_views は読み書きされなくなる。削除は Phase 3 の旧テーブル削除（計画の 8）にまとめる。
-- 旧表の件数は新表へ移さない（公開前のテスト時のデータのため。計画の判断 F）。
-- 呼び出し元は service_role（/api/vendor/posts/stats）だけ。引数と戻り値の形は変えない。

create or replace function public.get_view_counts(content_ids uuid[])
returns table (vendor_content_id uuid, cnt bigint)
language sql
stable
set search_path = ''
as $$
  select d.vendor_content_id, sum(d.count)::bigint as cnt
  from public.content_view_daily d
  where d.vendor_content_id = any(content_ids)
  group by d.vendor_content_id;
$$;

revoke execute on function public.get_view_counts(uuid[]) from public, anon, authenticated;
grant execute on function public.get_view_counts(uuid[]) to service_role;
