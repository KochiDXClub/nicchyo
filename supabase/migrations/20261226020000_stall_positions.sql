-- 区画（market_locations）の、実際の位置の記録。
--
-- market_locations の緯度経度は、2D の地図で見やすいように列の間を広げた位置で、実際の位置ではない。
-- 実際の位置はここに追記で残し、3D の表示や、2D の並びの計算の元にする。
-- 記録が無い区画は「未確認」で、読む側が推定する（推定値はここに入れない）。
-- 直すときも前の行は消さない。区画を消しても履歴が残るよう、外部キーは張らない（stall_measurements と同じ）。
create table public.stall_positions (
  version     bigint generated always as identity primary key,
  recorded_at timestamptz not null default now(),
  actor       uuid not null,
  market_id   uuid not null,
  location_id uuid not null,
  -- 屋台の中心
  latitude    double precision not null check (latitude between -90 and 90),
  longitude   double precision not null check (longitude between -180 and 180),
  -- 客に向いている面の方角（北から時計回りの度）。わからなければ null
  facing      integer check (facing between 0 and 359),
  -- pin: 細かい地図の上で指した / survey: 現地で測った
  method      text not null check (method in ('pin', 'survey')),
  -- 見込みの誤差（m）
  accuracy_m  double precision not null check (accuracy_m > 0 and accuracy_m <= 20)
);
comment on table public.stall_positions is
  '区画の実際の位置の追記履歴。最新の version が今の位置。読むのは current_stall_positions、書くのは record_stall_position だけ。';
create index stall_positions_location_idx on public.stall_positions (market_id, location_id, version desc);

alter table public.stall_positions enable row level security;
revoke all on public.stall_positions from public, anon, authenticated, service_role;
grant select on public.stall_positions to service_role;

-- 公開中の市の、今ある区画の最新の位置。記録した人と、過去の位置は返さない。
create function public.current_stall_positions(p_market uuid)
returns table (location_id uuid, version bigint, latitude double precision, longitude double precision,
  facing integer, method text, accuracy_m double precision, recorded_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct on (p.location_id)
    p.location_id, p.version, p.latitude, p.longitude, p.facing, p.method, p.accuracy_m, p.recorded_at
  from public.stall_positions p
  join public.market_locations l on l.id = p.location_id and l.market_id = p.market_id
  join public.markets m on m.id = p.market_id
  where p.market_id = p_market and (m.is_public or (select auth.role()) = 'service_role')
  order by p.location_id, p.version desc
$$;
revoke all on function public.current_stall_positions(uuid) from public;
grant execute on function public.current_stall_positions(uuid) to anon, authenticated, service_role;

-- 1 区画の位置を追記する。p_expected は、画面が読んだ最新の version（記録が無ければ null）。
create function public.record_stall_position(p_actor uuid, p_market uuid, p_location uuid, p_expected bigint,
  p_latitude double precision, p_longitude double precision, p_facing integer, p_method text, p_accuracy double precision)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_lat double precision;
  v_lng double precision;
  v_latest bigint;
  v_version bigint;
begin
  -- 同じ区画への保存は 1 つずつ通す
  select latitude, longitude into v_lat, v_lng from public.market_locations
    where id = p_location and market_id = p_market for update;
  if not found then return '{"status":"missing"}'; end if;
  select max(version) into v_latest from public.stall_positions where location_id = p_location and market_id = p_market;
  if v_latest is distinct from p_expected then return '{"status":"stale"}'; end if;
  -- 2D の位置と 60m より離れていたら、別の区画と取り違えている
  if sqrt(power((p_latitude - v_lat) * 111000, 2) + power((p_longitude - v_lng) * 111000 * cos(radians(v_lat)), 2)) > 60 then
    return '{"status":"far"}';
  end if;
  insert into public.stall_positions (actor, market_id, location_id, latitude, longitude, facing, method, accuracy_m)
    values (p_actor, p_market, p_location, p_latitude, p_longitude, p_facing, p_method, p_accuracy)
    returning version into v_version;
  return jsonb_build_object('status', 'ok', 'version', v_version);
end $$;
revoke all on function public.record_stall_position(uuid, uuid, uuid, bigint, double precision, double precision, integer, text, double precision)
  from public, anon, authenticated;
grant execute on function public.record_stall_position(uuid, uuid, uuid, bigint, double precision, double precision, integer, text, double precision)
  to service_role;
