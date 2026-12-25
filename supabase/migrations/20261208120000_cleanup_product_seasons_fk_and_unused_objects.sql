-- テーブル設計の後片付け（DB設計の見直し・その1）。
--
-- 1. product_seasons に products への外部キーを付け直す。
--    最初のマイグレーション（20260224007000）では on delete cascade 付きで作っていたが、
--    20260414081611_remote_schema で外れたままになっていた。そのあいだに商品が消えても旬の行が残り、
--    本番では product_seasons の全行（5874行・1650商品ぶん）が存在しない商品を指している。
--    指す先の無い行は読んでも使われないので消し、外部キーを付けて以後は商品と一緒に消えるようにする。
--
-- 2. 使われていないオブジェクトを消す。
--    - market_locations_backup_20261010 / market_locations_backup_20261010b
--      10/10 の地図作業のときに本番で手作りした退避用のテーブル。マイグレーションにもコードにも出てこない。PK も無い。
--    - security_reports（20260414200000）: 週次セキュリティレポートの保存先。コードから参照が無く、0行。
--    - match_store_notes（20261001160000）: どこからも呼ばれていない（にちよさんは match_store_knowledge を使う）。
--
-- 3. reports.target_type から 'kotodute' を外す。ことづて（kotodutes）は 20260817211500 で削除済み。
--    'kotodute' の通報が1件でも残っている DB では、記録を消さないよう制約は変えずに NOTICE だけ出す。
--
-- 破壊的な文: DELETE FROM（product_seasons の孤立行）、DROP TABLE ×3、DROP FUNCTION。docs/RELEASE.md §4.2 に記載。

-- ── 1. product_seasons → products の外部キー ─────────────────────────────

delete from public.product_seasons ps
where not exists (select 1 from public.products p where p.id = ps.product_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.product_seasons'::regclass
      and conname = 'product_seasons_product_id_fkey'
  ) then
    alter table public.product_seasons
      add constraint product_seasons_product_id_fkey
      foreign key (product_id) references public.products(id) on delete cascade;
  end if;
end;
$$;

-- ── 2. 使われていないオブジェクト ─────────────────────────────────────

drop table if exists public.market_locations_backup_20261010;
drop table if exists public.market_locations_backup_20261010b;
drop table if exists public.security_reports;
drop function if exists public.match_store_notes(vector, uuid, text, int, float);

-- ── 3. reports.target_type から 'kotodute' を外す ──────────────────────

do $$
begin
  if exists (select 1 from public.reports where target_type = 'kotodute') then
    raise notice 'reports に kotodute の通報が残っているため、target_type の制約は変えません';
    return;
  end if;

  alter table public.reports drop constraint if exists reports_target_type_check;
  alter table public.reports
    add constraint reports_target_type_check check (target_type in ('vendor', 'content'));
end;
$$;
