-- 開催日ごとに、その日の出店（どの店が・どこに・何を並べていたか）を版つきで残す。
-- 目的: 区画の座標・店名・商品は「今の値」しか持っていないので、地図や商品を編集すると過去の開催日を再現できなくなる。
--       開催日の夕方に写しを取り、あとからその日の市を（3D などで）再現できるようにする。
-- 天気は market_weather_hourly、開催の中止・休市は market_days が日付ごとに持っているので、ここには写さない。
-- 書き込みは定期処理（/api/admin/market-day-snapshots）が service_role で行う。来訪者・一般ユーザーは読み書きできない。
-- 公開する画面ができたら、そのときに、今も公開中の店だけを返す読む口を足す。

create table if not exists public.market_day_snapshots (
  market_id   uuid        not null references public.markets(id),
  market_date date        not null,
  -- 取り直したときは行を書き換えず、次の版を足す。使うのはいちばん新しい版
  version     integer     not null check (version >= 1),
  -- 写しを取った時刻。開催日より後なら、店名・位置・商品はその時刻の値（当日の値とは限らない）
  captured_at timestamptz not null default now(),
  -- 取った時点の店の数。店の削除で明細が減っても、当日の規模が分かるように持つ
  shop_count  integer     not null check (shop_count > 0),
  primary key (market_id, market_date, version)
);

create table if not exists public.market_day_snapshot_shops (
  market_id        uuid    not null,
  market_date      date    not null,
  version          integer not null,
  -- 店が削除されたら、過去の記録からもその店の行を消す
  vendor_id        uuid    not null references public.vendors(id) on delete cascade,
  shop_name        text,
  category_id      uuid,
  -- 区画は地図の編集で消えることがあるので外部キーにしない。位置は下の列の写しを正とする
  location_id      uuid,
  marker_code      text,
  area_id          uuid,
  latitude         double precision check (latitude between -90 and 90),
  longitude        double precision check (longitude between -180 and 180),
  road_side        text,
  -- 位置の根拠。schedule=その日の予定 / dated=その日の日付の配置 / map=日付のない常設の配置（公開地図に出ていただけ）
  -- null は、出店すると答えたが場所が決まっていない店
  placement        text    check (placement in ('schedule', 'dated', 'map')),
  -- 出店者本人の回答。confirmed=出店する / closed=休む / unconfirmed=回答なし（出店したとは言えない）
  attendance       text    not null check (attendance in ('confirmed', 'closed', 'unconfirmed')),
  -- その日の割り当てとして記録した屋台の寸法と向き。無ければ null
  width_mm         integer check (width_mm > 0),
  depth_mm         integer check (depth_mm > 0),
  bearing          smallint check (bearing between 0 and 179),
  -- 主な商品の名前と値段（円）。並び順のまま [{"name": "...", "price": 300}]
  products         jsonb   not null default '[]'::jsonb check (jsonb_typeof(products) = 'array'),
  primary key (market_id, market_date, version, vendor_id),
  foreign key (market_id, market_date, version) references public.market_day_snapshots (market_id, market_date, version),
  check ((placement is null) = (location_id is null)),
  check (location_id is null or (latitude is not null and longitude is not null))
);

comment on table public.market_day_snapshots is '開催日の出店の写し（版ごとに1行）。上書きせず、取り直しは版を足す。';
comment on table public.market_day_snapshot_shops is '開催日の出店の写しの明細（1店1行）。位置・店名・商品は写しを取った時点の値。';

-- 店の削除で明細を消すときに使う
create index if not exists market_day_snapshot_shops_vendor_idx on public.market_day_snapshot_shops (vendor_id);

alter table public.market_day_snapshots enable row level security;
alter table public.market_day_snapshot_shops enable row level security;
revoke all on table public.market_day_snapshots, public.market_day_snapshot_shops from public, anon, authenticated, service_role;
-- 記録を書き換えないよう、更新と削除は service_role にも許さない
grant select, insert on table public.market_day_snapshots, public.market_day_snapshot_shops to service_role;

-- 1開催日の写しを、見出しと明細を分けずに1回で保存する。保存した版を返す。
-- すでに写しがあり p_recapture が false なら、何もせず null を返す（定期処理が同時に2回動いても二重にならない）。
create or replace function public.save_market_day_snapshot(p_market uuid, p_date date, p_recapture boolean, p_shops jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  latest integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('market-day-snapshot'), pg_catalog.hashtext(p_market::text || p_date::text));
  select max(s.version) into latest from public.market_day_snapshots s
    where s.market_id = p_market and s.market_date = p_date;
  if latest is not null and not coalesce(p_recapture, false) then return null; end if;
  latest := coalesce(latest, 0) + 1;

  insert into public.market_day_snapshots (market_id, market_date, version, shop_count)
    values (p_market, p_date, latest, pg_catalog.jsonb_array_length(p_shops));
  insert into public.market_day_snapshot_shops
    (market_id, market_date, version, vendor_id, shop_name, category_id, location_id, marker_code, area_id,
     latitude, longitude, road_side, placement, attendance, width_mm, depth_mm, bearing, products)
  select p_market, p_date, latest, r.vendor_id, r.shop_name, r.category_id, r.location_id, r.marker_code, r.area_id,
     r.latitude, r.longitude, r.road_side, r.placement, r.attendance, r.width_mm, r.depth_mm, r.bearing, r.products
  from pg_catalog.jsonb_to_recordset(p_shops) as r(
    vendor_id uuid, shop_name text, category_id uuid, location_id uuid, marker_code text, area_id uuid,
    latitude double precision, longitude double precision, road_side text, placement text, attendance text,
    width_mm integer, depth_mm integer, bearing smallint, products jsonb);
  return latest;
end;
$$;

revoke all on function public.save_market_day_snapshot(uuid, date, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.save_market_day_snapshot(uuid, date, boolean, jsonb) to service_role;
