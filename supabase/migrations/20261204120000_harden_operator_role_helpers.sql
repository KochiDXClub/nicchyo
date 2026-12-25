-- 運営判定のヘルパー（current_user_role() / is_operator()）の権限と search_path を締める（#528・#551 のレビューの引き継ぎ）
--
-- 1. anon から EXECUTE を剥奪する
--    20260904090000 は `revoke ... from public` だけだった。Supabase は public スキーマに作った関数へ
--    既定の権限（ALTER DEFAULT PRIVILEGES）で anon / authenticated に個別に EXECUTE を付けるため、
--    public から剥奪しても anon の EXECUTE は残っていた（20261007120000 のコメントは「与えていない」と書いていたが、実際は残りうる）。
--    anon は運営になりえないので、anon からは明示的に剥奪する。
--
--    影響の確認（このマイグレーションを書いた時点）:
--      - この2関数を使うポリシーはすべて `to authenticated`:
--        20260904090000（vendor_inquiries・replies）・20261001150000（vendor_owner_profiles）・
--        20261004120000（vendors の運営向け）・20261007120000・20261007130000（admin_notifications）・
--        20261104100000（storage の連絡添付）・20261118150352（map_route_points）・20261125100000（market_areas_select_admin）。
--        anon のリクエストではポリシー自体が評価されないので、権限が無くても失敗しない。
--      - トリガー guard_vendor_contents_moderation は `current_user = 'authenticated'` のときだけ is_operator() を呼ぶ。
--        anon は vendor_contents に書けない。
--
-- 2. search_path を '' にする
--    関数の中身はスキーマを完全修飾（auth.jwt()・public.current_user_role()）しているので、
--    空の search_path でも動く。public に同名の関数・演算子を置かれて差し替えられる余地をなくす。
--    （coalesce などの組み込みは pg_catalog にあり、search_path が空でも常に見える）
--
-- 冪等: revoke / grant / alter function は何度流しても同じ結果になる。

revoke execute on function public.current_user_role() from anon;
revoke execute on function public.is_operator() from anon;

-- 念のため、必要なロールへの付与をもう一度明示する（20260904090000 と同じ）
grant execute on function public.current_user_role(), public.is_operator()
  to authenticated, service_role;

alter function public.current_user_role() set search_path = '';
alter function public.is_operator() set search_path = '';
