-- 関数の権限の後片付け（2026-12 のリポジトリ監査 SEC-DB-04・SEC-DB-06）。
--
-- 1. market_weekday_for_location / market_day_matches_location の EXECUTE を anon・authenticated から剥奪する
--    20261118150000 は `revoke all ... from public` と service_role への grant だけだった。
--    Supabase は public スキーマに作った関数へ、既定の権限（ALTER DEFAULT PRIVILEGES）で anon / authenticated に
--    個別に EXECUTE を付けるため、public から剥奪しても anon / authenticated の EXECUTE は残る
--    （20261204120000 と同じ事情）。2関数は SECURITY DEFINER なので、RLS を通らずに
--    任意の場所 ID から市の曜日を引ける（PostgREST の /rpc から直接呼べる）。
--
--    影響の確認（このマイグレーションを書いた時点）:
--      - 2関数を呼ぶのは、同じ 20261118150000 で作った SECURITY DEFINER の関数だけ
--        （assert_market_rule_weekday / assert_market_override_weekday のトリガー、
--         set_market_place_override / end_market_schedule_rule の RPC）。
--        SECURITY DEFINER の中からの呼び出しは関数の所有者の権限で通るので、anon / authenticated の権限は要らない。
--      - アプリのコード（app/・lib/）からは呼んでいない。
--
-- 2. notify_kotodute_reported() を消す
--    ことづて（kotodutes）は 20260817211500 で削除済みで、この関数を呼ぶトリガーも一緒に消えている。
--    20261007130000 でもトリガーは復元していない。呼ばれない SECURITY DEFINER 関数が残っているだけなので消す。
--
-- 破壊的な文: REVOKE ×2、DROP FUNCTION ×1。docs/RELEASE.md §4.2 に記載。
-- 冪等: revoke / grant / drop function if exists は何度流しても同じ結果になる。

revoke execute on function public.market_weekday_for_location(uuid) from anon, authenticated;
revoke execute on function public.market_day_matches_location(uuid, date) from anon, authenticated;

-- 念のため、必要なロールへの付与をもう一度明示する（20261118150000 と同じ）
grant execute on function public.market_weekday_for_location(uuid) to service_role;
grant execute on function public.market_day_matches_location(uuid, date) to service_role;

drop function if exists public.notify_kotodute_reported();
