-- 3D スタジオ（nicchyo-3d-studio）から、管理者が出店場所を足す・消す・住所番号を変える入口。
--
-- admin_record_stall_position と同じ形で、Supabase にログインした本人のトークンで呼ぶ。
--   - 番号は住所番号（official_number と branch_number）だけを変える。店番（store_number）は、場所を区別するための
--     通し番号で、地理的な意味を持たないので、足すときに空きを振るだけで変えない。
--   - 保存のたびに地図の版（map_layout_version）を進める。開いたままの 2D の地図編集が、古い内容で上書きするのを防ぐ。
--   - 操作は admin_audit_logs に残す。
-- 2D の地図の位置（market_locations の緯度経度）は、見やすいように列の間を広げた位置。足すときは、実際の位置から
-- 道の上の距離だけを引き継ぎ、中心線からの離れ方は近くの場所に合わせる。

-- 呼んだ人が今も管理者で、ログインが続いているかを確かめ、メールアドレスを返す。下の 3 つの関数の中からだけ使う
create function public.require_live_admin() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_email text;
begin
  -- トークンは、管理者を外しても、ログアウトしても、最大 1 時間使える。user_metadata は本人が書き換えられるため、見ない
  select u.email into v_email from auth.users u
    join auth.sessions s on s.user_id = u.id and s.id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
    where u.id = (select auth.uid()) and u.raw_app_meta_data ->> 'role' = 'admin'
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
      and (s.not_after is null or s.not_after > now());
  if not found then raise exception '管理者だけが操作できます' using errcode = '42501'; end if;
  return v_email;
end $$;
revoke all on function public.require_live_admin() from public, anon, authenticated, service_role;

-- 操作の記録に出す、住所番号の書き方
create function public.market_address_label(p_number integer, p_branch integer) returns text
language sql immutable set search_path = '' as $$
  select case when p_number is null then '未設定' else concat_ws('-', p_number, p_branch) end
$$;
revoke all on function public.market_address_label(integer, integer) from public, anon, authenticated, service_role;

-- 住所番号を変える。p_expected_* は、画面が読んだときの番号。p_number が null なら番号を外す
create function public.admin_set_market_place_address(p_market uuid, p_location uuid,
  p_expected_number integer, p_expected_branch integer, p_number integer, p_branch integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := public.require_live_admin();
  v_place public.market_locations;
  v_constraint text;
begin
  if (p_number is null and p_branch is not null) or p_number not between 1 and 99999 or p_branch not between 1 and 99999 then
    return '{"status":"invalid"}';
  end if;
  -- 地図編集の保存と同じ順（版、場所）でロックする
  perform 1 from public.map_layout_version where id for update;
  select * into v_place from public.market_locations where id = p_location and market_id = p_market for update;
  if not found then return '{"status":"missing"}'; end if;
  if (v_place.official_number, v_place.branch_number) is distinct from (p_expected_number, p_expected_branch) then
    return jsonb_build_object('status', 'stale', 'number', v_place.official_number, 'branch', v_place.branch_number);
  end if;
  begin
    update public.market_locations set official_number = p_number, branch_number = p_branch where id = p_location;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint <> 'market_locations_market_official_number_uidx' then raise; end if;
    return '{"status":"taken"}';
  end;
  update public.map_layout_version set version = version + 1, updated_at = now() where id;
  insert into public.admin_audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, target_name, details)
    values ((select auth.uid()), v_email, 'admin', 'market_place_address', 'market_location', p_location::text, v_place.store_number::text,
      format('住所番号 %s → %s（3D スタジオ）', public.market_address_label(v_place.official_number, v_place.branch_number),
        public.market_address_label(p_number, p_branch)));
  return '{"status":"ok"}';
end $$;
comment on function public.admin_set_market_place_address(uuid, uuid, integer, integer, integer, integer) is
  '管理者が自分のログインで、出店場所の住所番号を変える（3D スタジオ用）。市の中で重なる番号は taken。管理者でなければ 42501。';

-- 出店場所を足し、置いた位置を実際の位置の記録にも残す。
-- p_latitude / p_longitude / p_facing は、3D の街並みの上で置いた位置と、店先の向き。p_road と p_side は、並ぶ列
create function public.admin_add_market_place(p_market uuid, p_road text, p_side text, p_area uuid,
  p_number integer, p_branch integer, p_latitude double precision, p_longitude double precision, p_facing integer, p_accuracy double precision)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  -- 緯度・経度 1 度の長さ（m）。lib/map/roadSlotPosition.ts（地図編集の計算）と同じ値
  c_lat constant double precision := 110540;
  c_lng constant double precision := 111320;
  -- 道の中心線からこれより離れた所には置けない（m）。地図編集の、道への吸着と同じ
  c_reach constant double precision := 18;
  -- 近くに同じ列の場所が無いときの、中心線からの離れ方（m）。日曜市の標準
  c_offset constant double precision := 7.5;
  v_email text := public.require_live_admin();
  v_district text;
  v_limit integer;
  v_free integer;
  v_at record;
  v_offset double precision;
  v_lat double precision;
  v_lng double precision;
  v_sign integer := case p_side when 'left' then 1 else -1 end;
  v_id uuid;
  v_recorded jsonb;
  v_constraint text;
begin
  if p_side is null or p_side not in ('left', 'right') or (p_number is null and p_branch is not null)
    or p_number not between 1 and 99999 or p_branch not between 1 and 99999
    or p_latitude is null or p_longitude is null or not p_latitude between -90 and 90 or not p_longitude between -180 and 180 then
    return '{"status":"invalid"}';
  end if;
  if not exists (select 1 from public.map_road_markets where road_id = p_road and market_id = p_market) then return '{"status":"invalid"}'; end if;
  if p_area is not null then
    select label into v_district from public.market_areas where id = p_area and market_id = p_market;
    if not found then return '{"status":"invalid"}'; end if;
  end if;

  -- ここから先は、ほかの追加と地図編集の保存を待たせる。店番と空きの数が、数えたあとに変わらない
  perform 1 from public.map_layout_version where id for update;

  -- 空いている場所の上限は、地図編集と同じ設定（無ければ 300。lib/map/mapSettingsDefaults.ts）に従う
  select case when jsonb_typeof(value -> 'maxUnassignedShopMarkers') = 'number' then round((value ->> 'maxUnassignedShopMarkers')::numeric)::integer end
    into v_limit from public.system_settings where key = 'map';
  if (select count(*) from public.market_locations l where not exists (
    select 1 from public.location_assignments a where a.location_id = l.id)) >= coalesce(v_limit, 300) then return '{"status":"full"}'; end if;
  select n into v_free from generate_series(1, 999) n
    where not exists (select 1 from public.market_locations where store_number = n) order by n limit 1;
  if v_free is null then return '{"status":"full"}'; end if;

  -- 道の線の上で、置いた位置にいちばん近い地点。lib/map/roadSlotPosition.ts の projectOntoRoad と同じ計算
  with points as (
    select latitude as lat, longitude as lng, lead(latitude) over w as next_lat, lead(longitude) over w as next_lng, row_number() over w as nth
    from public.map_route_points where road_id = p_road window w as (order by sort_order)
  ), segments as (
    select *, (next_lng - lng) * c_lng * cos(radians(lat)) as dx, (next_lat - lat) * c_lat as dy,
      (p_longitude - lng) * c_lng * cos(radians(lat)) as px, (p_latitude - lat) * c_lat as py
    from points where next_lat is not null and (next_lat, next_lng) is distinct from (lat, lng)
  ), nearest as (
    select *, sqrt(dx * dx + dy * dy) as length, least(greatest((px * dx + py * dy) / (dx * dx + dy * dy), 0), 1) as t from segments
  )
  select lat + dy * t / c_lat as lat, lng + dx * t / (c_lng * cos(radians(lat))) as lng, -dy / length as left_x, dx / length as left_y,
    coalesce(sum(length) over (order by nth rows between unbounded preceding and 1 preceding), 0) + length * t as along,
    sqrt(power(px - dx * t, 2) + power(py - dy * t, 2)) as gap
    into v_at from nearest order by gap limit 1;
  if v_at.gap is null or not v_at.gap <= c_reach then return '{"status":"far"}'; end if;

  select avg(road_offset_m) into v_offset from (
    select road_offset_m from public.market_locations
    where road_id = p_road and road_side = p_side and market_id = p_market
    order by abs(road_distance_m - v_at.along) limit 2) near;
  v_offset := coalesce(v_offset, c_offset);
  v_lat := v_at.lat + v_at.left_y * v_offset * v_sign / c_lat;
  v_lng := v_at.lng + v_at.left_x * v_offset * v_sign / (c_lng * cos(radians(v_at.lat)));

  begin
    insert into public.market_locations (market_id, store_number, latitude, longitude, district, chome_locked,
      road_id, road_distance_m, road_side, road_offset_m, official_number, branch_number)
    values (p_market, v_free, v_lat, v_lng, v_district, v_district is not null,
      p_road, v_at.along, p_side, v_offset, p_number, p_branch)
    returning id into v_id;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint <> 'market_locations_market_official_number_uidx' then raise; end if;
    return '{"status":"taken"}';
  end;
  v_recorded := public.record_stall_position((select auth.uid()), p_market, v_id, null, p_latitude, p_longitude, p_facing, 'pin', p_accuracy);
  -- 場所だけが残らないよう、全部を取り消す
  if v_recorded ->> 'status' <> 'ok' then raise exception '実際の位置を記録できません: %', v_recorded; end if;
  update public.map_layout_version set version = version + 1, updated_at = now() where id;
  insert into public.admin_audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, target_name, details)
    values ((select auth.uid()), v_email, 'admin', 'market_place_add', 'market_location', v_id::text, v_free::text,
      format('住所番号 %s、%s、道 %s の%s側 %sm（3D スタジオ: %s, %s）', public.market_address_label(p_number, p_branch), coalesce(v_district, '丁目なし'),
        p_road, case p_side when 'left' then '左' else '右' end, round(v_at.along::numeric, 1), round(p_latitude::numeric, 6), round(p_longitude::numeric, 6)));
  return jsonb_build_object('status', 'ok', 'id', v_id, 'store_number', v_free, 'version', v_recorded -> 'version');
end $$;
comment on function public.admin_add_market_place(uuid, text, text, uuid, integer, integer, double precision, double precision, integer, double precision) is
  '管理者が自分のログインで、出店場所を足す（3D スタジオ用）。2D の位置は道の上の距離と近くの場所から決める。管理者でなければ 42501。';

-- 使われたことのない出店場所を消す。p_expected_* は、画面が読んだときの住所番号
create function public.admin_delete_market_place(p_market uuid, p_location uuid, p_expected_number integer, p_expected_branch integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := public.require_live_admin();
  v_place public.market_locations;
begin
  perform 1 from public.map_layout_version where id for update;
  -- 外部キーで結ぶ行の追加は、この行のロックを待つ。確かめたあとに、配置や予定が足されることはない
  select * into v_place from public.market_locations where id = p_location and market_id = p_market for update;
  if not found then return '{"status":"missing"}'; end if;
  if (v_place.official_number, v_place.branch_number) is distinct from (p_expected_number, p_expected_branch) then
    return jsonb_build_object('status', 'stale', 'number', v_place.official_number, 'branch', v_place.branch_number);
  end if;
  -- 配置は一緒に消え、現場登録は紐づけが外れてしまうので、外部キーに任せずに断る。名前付きの場所は、
  -- 既存のトリガーも消させない。開催日の写しと現地の実測には外部キーが無い
  if v_place.place_name is not null
    or exists (select 1 from public.location_assignments where location_id = p_location)
    or exists (select 1 from public.market_place_memberships where location_id = p_location)
    or exists (select 1 from public.market_place_schedule_overrides where location_id = p_location)
    or exists (select 1 from public.market_place_number_counters where location_id = p_location)
    or exists (select 1 from public.vendors where market_place_id = p_location)
    or exists (select 1 from public.vendor_intention_responses where place_id = p_location)
    or exists (select 1 from public.field_shop_locations where marker_id = p_location)
    or exists (select 1 from public.stall_measurements where location_id = p_location)
    or exists (select 1 from public.market_day_snapshot_shops where location_id = p_location) then
    return '{"status":"used"}';
  end if;
  delete from public.market_locations where id = p_location;
  update public.map_layout_version set version = version + 1, updated_at = now() where id;
  insert into public.admin_audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, target_name, details)
    values ((select auth.uid()), v_email, 'admin', 'market_place_delete', 'market_location', p_location::text, v_place.store_number::text,
      format('住所番号 %s、%s、2D の位置 %s, %s（3D スタジオ）', public.market_address_label(v_place.official_number, v_place.branch_number),
        coalesce(v_place.district, '丁目なし'), round(v_place.latitude::numeric, 6), round(v_place.longitude::numeric, 6)));
  return '{"status":"ok"}';
end $$;
comment on function public.admin_delete_market_place(uuid, uuid, integer, integer) is
  '管理者が自分のログインで、使われたことのない出店場所を消す（3D スタジオ用）。店・予定・過去の配置などがあれば used。管理者でなければ 42501。';

revoke all on function public.admin_set_market_place_address(uuid, uuid, integer, integer, integer, integer) from public, anon, service_role;
revoke all on function public.admin_add_market_place(uuid, text, text, uuid, integer, integer, double precision, double precision, integer, double precision) from public, anon, service_role;
revoke all on function public.admin_delete_market_place(uuid, uuid, integer, integer) from public, anon, service_role;
grant execute on function public.admin_set_market_place_address(uuid, uuid, integer, integer, integer, integer) to authenticated;
grant execute on function public.admin_add_market_place(uuid, text, text, uuid, integer, integer, double precision, double precision, integer, double precision) to authenticated;
grant execute on function public.admin_delete_market_place(uuid, uuid, integer, integer) to authenticated;
