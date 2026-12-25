-- 住所の一意性を「市＋住所（官番号）＋枝番」に変える（市ごとに同じ住所を持てるように）。
-- 今の索引は市をまたいで一意のため、木曜市と日曜市で同じ住所 1 を両方登録できない。
-- 新しい索引は今の索引より緩いので、既存の行で衝突することはない（件数の事前確認は不要）。
-- 順序: 新しい索引を先に作り、そのあと今の索引を外す（その間も一意性が保たれる）。

create unique index if not exists market_locations_market_official_number_uidx
  on public.market_locations (market_id, official_number, coalesce(branch_number, 0))
  where official_number is not null;

drop index if exists public.market_locations_official_number_uidx;
