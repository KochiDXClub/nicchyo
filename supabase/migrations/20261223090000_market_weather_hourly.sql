-- 開催日ごとに、市の場所の天気を1時間ごとに残す market_weather_hourly を追加する。
-- 目的: その日の市をあとからデジタル上で再現したり（雲・雨・風・日差し）、出店や人出と比べたりするため。
-- 値は Open-Meteo（https://open-meteo.com/ 、CC BY 4.0）の数値予報・再解析の値で、観測所の実測値ではない。
-- 書き込みは定期処理（/api/admin/market-weather）が service_role で行う。来訪者・一般ユーザーは読み書きできない。
-- 公開する画面ができたら、そのときに読む口（view やポリシー）を足す。

create table if not exists public.market_weather_hourly (
  market_id               uuid             not null references public.markets(id) on delete cascade,
  -- 開催日（JST）。observed_at の JST の日付と同じ
  market_date             date             not null,
  -- 値の時刻。気温・雲量などはその時刻の値、降水量は直前1時間の合計、日射量は直前1時間の平均
  -- （例: JST 8:00 の行の降水量は 7:00〜8:00 の合計）
  observed_at             timestamptz      not null,
  -- 天気を取った地点（その市の区画の座標の平均）
  latitude                double precision not null check (latitude between -90 and 90),
  longitude               double precision not null check (longitude between -180 and 180),
  temperature_c           real,
  relative_humidity_pct   smallint         check (relative_humidity_pct between 0 and 100),
  precipitation_mm        real             check (precipitation_mm >= 0),
  cloud_cover_pct         smallint         check (cloud_cover_pct between 0 and 100),
  -- WMO の天気コード（0=快晴、61=弱い雨 など）
  weather_code            smallint         check (weather_code between 0 and 99),
  wind_speed_ms           real             check (wind_speed_ms >= 0),
  -- 風の吹いてくる向き（0=北、90=東）
  wind_direction_deg      smallint         check (wind_direction_deg between 0 and 360),
  wind_gust_ms            real             check (wind_gust_ms >= 0),
  -- 日射量（W/m²）。3D で日差しの強さを決める元になる
  shortwave_radiation_wm2 real             check (shortwave_radiation_wm2 >= 0),
  source                  text             not null check (source in ('open-meteo-forecast', 'open-meteo-archive')),
  fetched_at              timestamptz      not null default now(),
  constraint market_weather_hourly_pkey primary key (market_id, observed_at),
  constraint market_weather_hourly_date_matches check (market_date = (observed_at at time zone 'Asia/Tokyo')::date)
);

comment on table public.market_weather_hourly is '開催日の市の場所の天気（1時間ごと、Open-Meteo の値）。デジタル上の再現と分析に使う。';
comment on column public.market_weather_hourly.source is 'open-meteo-forecast=予報APIの過去分 / open-meteo-archive=過去の再解析';

create index if not exists market_weather_hourly_date_idx
  on public.market_weather_hourly (market_date desc, market_id);

alter table public.market_weather_hourly enable row level security;
revoke all on table public.market_weather_hourly from public, anon, authenticated;
grant select, insert, update on table public.market_weather_hourly to service_role;

-- 天気をまだ取っていない開催日と、その市の地点を返す。
-- 開催日の判定は market_is_held_on（開催曜日で中止・休市でない日と、特別開催の日）に任せる。
-- 地点はその市の区画（market_locations）の座標の平均。区画が1つも無い市は返さない。
-- 一度に見る期間は 366 日まで（過去分をまとめて埋めるときに、呼び出し側で区切る）。
-- 呼ぶのは service_role だけなので、呼んだ人の権限で動かす（security invoker）。
create or replace function public.market_weather_targets(p_from date, p_to date)
returns table (market_id uuid, market_date date, latitude double precision, longitude double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, d.day::date, c.lat, c.lng
  from public.markets m
  join lateral (
    select avg(l.latitude) as lat, avg(l.longitude) as lng
    from public.market_locations l
    where l.market_id = m.id
  ) c on c.lat is not null and c.lng is not null
  cross join lateral generate_series(p_from, p_to, interval '1 day') as d(day)
  where p_from is not null and p_to is not null
    and p_from <= p_to and p_to - p_from <= 366
    and public.market_is_held_on(m.id, d.day::date)
    and not exists (
      select 1 from public.market_weather_hourly w
      where w.market_id = m.id and w.market_date = d.day::date
    )
  order by d.day, m.id
$$;

revoke all on function public.market_weather_targets(date, date) from public, anon, authenticated;
grant execute on function public.market_weather_targets(date, date) to service_role;
