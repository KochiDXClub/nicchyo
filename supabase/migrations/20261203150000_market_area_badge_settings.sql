-- 丁目バッジの表示設定を、丁目（market_areas）ごとに持つ。
-- badge_lat / badge_lng: バッジを置く位置（未設定なら、店の平均位置を使う）。
-- badge_min_zoom / badge_max_zoom: バッジを出すズームの範囲（未設定なら既定の範囲）。
-- 既存の行は、すべて null のまま（既定の表示と同じ）。

alter table public.market_areas
  add column if not exists badge_lat double precision,
  add column if not exists badge_lng double precision,
  add column if not exists badge_min_zoom double precision,
  add column if not exists badge_max_zoom double precision;

alter table public.market_areas
  add constraint market_areas_badge_lat_range check (badge_lat is null or badge_lat between -90 and 90),
  add constraint market_areas_badge_lng_range check (badge_lng is null or badge_lng between -180 and 180),
  add constraint market_areas_badge_zoom_range check (
    (badge_min_zoom is null or badge_min_zoom between 0 and 24)
    and (badge_max_zoom is null or badge_max_zoom between 0 and 24)
    and (badge_min_zoom is null or badge_max_zoom is null or badge_min_zoom < badge_max_zoom)
  ),
  add constraint market_areas_badge_point_pair check ((badge_lat is null) = (badge_lng is null));

comment on column public.market_areas.badge_lat is '丁目バッジの表示位置（緯度）。null なら店の平均位置';
comment on column public.market_areas.badge_lng is '丁目バッジの表示位置（経度）。null なら店の平均位置';
comment on column public.market_areas.badge_min_zoom is '丁目バッジを出す最小のズーム。null なら既定';
comment on column public.market_areas.badge_max_zoom is '丁目バッジを出す最大のズーム（これ未満）。null なら既定';
