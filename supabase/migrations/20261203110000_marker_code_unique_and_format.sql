-- 出店位置の番号 marker_code（例: su005）を、市の中で一意にする（市 ＋ 番号）。
-- 形式は「接頭語 2 文字 ＋ 001〜999 の 3 桁」だけを許す。null は接頭語のない市と、店番が範囲外の行。
-- 店番 store_number は市の中でも一意なので、既存の行でこの制約が落ちることはない。

create unique index if not exists market_locations_market_marker_code_key
  on public.market_locations (market_id, marker_code)
  where marker_code is not null;

alter table public.market_locations
  drop constraint if exists market_locations_marker_code_format;

alter table public.market_locations
  add constraint market_locations_marker_code_format
  check (marker_code is null or marker_code ~ '^[a-z]{2}(00[1-9]|0[1-9][0-9]|[1-9][0-9]{2})$');
