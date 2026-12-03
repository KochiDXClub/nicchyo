-- 出店位置の番号（marker_no）を、市の中で一意にする。
-- 範囲（1〜999）は #20261203100000 の列の制約で守っている。null は対象外（接頭語のない市など）。
-- 店番 store_number は元から全体で一意なので、既存の行でこの制約が落ちることはない。

create unique index if not exists market_locations_market_marker_no_key
  on public.market_locations (market_id, marker_no)
  where marker_no is not null;
