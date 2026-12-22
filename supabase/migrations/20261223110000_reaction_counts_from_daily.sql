-- 投稿ごとのハート数（get_reaction_counts）の読み先を、ID なしの日ごとの件数（content_reaction_daily）に替える（#1069 判断 G）。
--
-- 同じ PR で、ハートの書き込み（/api/stories/[id]/reactions）も adjust_content_reaction に替える。
-- 旧表 content_reactions は読み書きされなくなる。削除は Phase 3 の旧テーブル削除（計画の 8）にまとめる。
-- 旧表の件数は新表へ移さない（公開前のテスト時のデータのため。計画の判断 F）。
--
-- 呼び出し元は service_role（/api/reactions/counts・/api/stories/[id]/reactions・/api/vendor/posts/stats）だけ。
-- これまでの定義は search_path の固定も実行権限の制限も無かったので、ここで揃える。
-- 引数と戻り値の形は変えない（呼び出し側はそのまま動く）。

create or replace function public.get_reaction_counts(content_ids uuid[])
returns table (vendor_content_id uuid, cnt bigint)
language sql
stable
set search_path = ''
as $$
  -- 日ごとの増減の合計。adjust_content_reaction が 0 未満にしないが、念のため丸める
  select d.vendor_content_id, greatest(sum(d.count), 0)::bigint as cnt
  from public.content_reaction_daily d
  where d.vendor_content_id = any(content_ids)
  group by d.vendor_content_id;
$$;

revoke execute on function public.get_reaction_counts(uuid[]) from public, anon, authenticated;
grant execute on function public.get_reaction_counts(uuid[]) to service_role;
