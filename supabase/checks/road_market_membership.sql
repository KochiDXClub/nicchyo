-- 道は複数の市に属せる（map_road_markets）。区画の市は、その道が対応している市に含まれていなければ置けないことを確かめる。
-- 既存の道は主の市を対応として持つ。テストは1つのトランザクションの中で行い、最後に取り消す。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/road_market_membership.sql

do $backfill$
begin
  if exists (
    select 1 from public.map_roads r
    where not exists (select 1 from public.map_road_markets m where m.road_id = r.id and m.market_id = r.market_id)
  ) then
    raise exception '既存の道の主の市が中間テーブルにありません';
  end if;
end
$backfill$;

do $member$
declare
  v_nichiyo uuid;
  v_mokuyo uuid;
  v_road text;
  v_nichiyo_only text := 'check-road-nichiyo-only';
  v_failed boolean := false;
begin
  select id into v_nichiyo from public.markets where slug = 'nichiyo';
  select id into v_mokuyo from public.markets where slug = 'mokuyo';
  select id into v_road from public.map_roads where market_id = v_nichiyo limit 1;
  if v_road is null then
    raise exception '日曜市の道が見つかりません（テストの前提）';
  end if;

  -- 日曜市だけの道を作る（主の市は中間テーブルに自動で入る）
  insert into public.map_roads (id, name, kind, width_meters, market_id) values (v_nichiyo_only, 'check', 'street', 10, v_nichiyo);

  -- 既存の道を木曜市にも対応させると、木曜市の区画が置ける
  insert into public.map_road_markets (road_id, market_id) values (v_road, v_mokuyo) on conflict do nothing;
  insert into public.market_locations (store_number, latitude, longitude, district, market_id, road_id, road_distance_m, road_side, road_offset_m)
  values (901, 33.56, 133.53, null, v_mokuyo, v_road, 1, 'left', 1);

  -- 木曜市の区画を、日曜市だけの道に置くと止まる
  begin
    insert into public.market_locations (store_number, latitude, longitude, district, market_id, road_id, road_distance_m, road_side, road_offset_m)
    values (903, 33.56, 133.53, null, v_mokuyo, v_nichiyo_only, 3, 'left', 1);
  exception when foreign_key_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception '道が対応していない市の区画が置けてしまいました';
  end if;

  raise exception 'check_rollback';
exception
  when others then
    if sqlerrm <> 'check_rollback' then
      raise;
    end if;
end
$member$;
