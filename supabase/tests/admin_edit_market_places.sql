-- 3D スタジオから、管理者が出店場所を足す・消す・住所番号を変える入口。最後に全部を取り消す。
begin;
do $$
declare
  fns text[] := array['public.admin_set_market_place_address(uuid,uuid,integer,integer,integer,integer)',
    'public.admin_add_market_place(uuid,text,text,uuid,integer,integer,double precision,double precision,integer,double precision)',
    'public.admin_delete_market_place(uuid,uuid,integer,integer)'];
  fn text;
  m uuid := (select id from public.markets where slug = 'nichiyo');
  other uuid := (select id from public.markets where slug <> 'nichiyo' limit 1);
  boss uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  boss_login uuid := gen_random_uuid();
  guest_login uuid := gen_random_uuid();
  area uuid;
  area_label text;
  a uuid;
  b uuid;
  shop uuid := gen_random_uuid();
  v bigint;
  logs bigint;
  places bigint;
  call text;
  r jsonb;
  row public.market_locations;
begin
  foreach fn in array fns loop
    if has_function_privilege('anon', fn, 'EXECUTE') or has_function_privilege('service_role', fn, 'EXECUTE')
      or not has_function_privilege('authenticated', fn, 'EXECUTE') then raise exception 'permissions: %', fn; end if;
  end loop;
  foreach fn in array array['public.require_live_admin()', 'public.market_address_label(integer,integer)'] loop
    if has_function_privilege('anon', fn, 'EXECUTE') or has_function_privilege('authenticated', fn, 'EXECUTE') then raise exception 'helper is open: %', fn; end if;
  end loop;

  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
    (boss, 'boss@example.test', '{"role":"admin"}', '{}'), (guest, 'guest@example.test', '{"role":"moderator"}', '{"role":"admin"}');
  insert into auth.sessions (id, user_id) values (boss_login, boss), (guest_login, guest);
  -- 東西にまっすぐな、長さ約 185m の道。点は 3 つ
  insert into public.map_roads (id, name, kind, width_meters, market_id) values ('test-road', '試しの道', 'market', 20, m);
  insert into public.map_route_points (id, latitude, longitude, sort_order, road_id) values
    ('test-1', 33.5, 133.5, 1, 'test-road'), ('test-2', 33.5, 133.501, 2, 'test-road'), ('test-3', 33.5, 133.502, 3, 'test-road');
  insert into public.market_areas (market_id, label) values (m, '試しの丁目') returning id, label into area, area_label;
  delete from public.system_settings where key = 'map';

  -- 管理者でない人は、どれも使えない
  perform set_config('request.jwt.claims', jsonb_build_object('sub', guest, 'session_id', guest_login, 'role', 'authenticated', 'app_metadata', '{"role":"admin"}'::jsonb)::text, true);
  foreach call in array array[
    format('public.admin_set_market_place_address(%L, %L, null, null, 1, null)', m, gen_random_uuid()),
    format('public.admin_add_market_place(%L, ''test-road'', ''left'', null, null, null, 33.5, 133.5015, 180, 2)', m),
    format('public.admin_delete_market_place(%L, %L, null, null)', m, gen_random_uuid())] loop
    begin
      set local role authenticated;
      execute 'select ' || call;
      raise exception 'not refused: %', call;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', boss, 'session_id', boss_login, 'role', 'authenticated')::text, true);
  select version into v from public.map_layout_version;

  -- 足す。3D の位置は、2 つめの区間の真ん中で、中心線の 3m 北
  r := public.admin_add_market_place(m, 'test-road', 'left', area, 90001, 2, 33.5 + 3 / 110540.0, 133.5015, 180, 2);
  if r ->> 'status' <> 'ok' then raise exception 'add: %', r; end if;
  a := (r ->> 'id')::uuid;
  select * into strict row from public.market_locations where id = a;
  if row.store_number <> (r ->> 'store_number')::integer or row.market_id <> m or row.official_number <> 90001 or row.branch_number <> 2
    or row.district <> area_label or row.area_id <> area or not row.chome_locked or row.road_id <> 'test-road' or row.road_side <> 'left' then
    raise exception 'added: %', row; end if;
  -- 道の始点から 1.5 区間。2D では、標準の 7.5m 離す
  if abs(row.road_distance_m - 0.0015 * 111320 * cos(radians(33.5))) > 0.01 or row.road_offset_m <> 7.5
    or abs(row.longitude - 133.5015) > 1e-9 or abs(row.latitude - (33.5 + 7.5 / 110540)) > 1e-9 then raise exception 'position: %', row; end if;
  if (select count(*) from public.stall_positions where location_id = a and version = (r ->> 'version')::bigint and abs(longitude - 133.5015) < 1e-9
    and facing = 180 and method = 'pin' and actor = boss) <> 1 then raise exception 'real position'; end if;

  -- 近くの場所に、離れ方を合わせる。右の列には、左の列の値を使わない
  update public.market_locations set road_offset_m = 9 where id = a;
  r := public.admin_add_market_place(m, 'test-road', 'left', null, null, null, 33.5, 133.5016, 180, 2);
  b := (r ->> 'id')::uuid;
  select * into strict row from public.market_locations where id = b;
  if row.road_offset_m <> 9 or row.official_number is not null or row.district is not null or row.chome_locked then raise exception 'neighbour: %', row; end if;
  r := public.admin_add_market_place(m, 'test-road', 'right', null, 90001, null, 33.5, 133.5016, 0, 2);
  select * into strict row from public.market_locations where id = (r ->> 'id')::uuid;
  if row.road_offset_m <> 7.5 or row.latitude >= 33.5 then raise exception 'right: %', row; end if;

  if (select version from public.map_layout_version) <> v + 3 then raise exception 'map version'; end if;
  if (select count(*) from public.admin_audit_logs where actor_id = boss and action = 'market_place_add') <> 3 then raise exception 'audit'; end if;

  -- 断った操作は、何も残さない
  v := v + 3;
  select count(*) into logs from public.admin_audit_logs;
  select count(*) into places from public.market_locations;
  foreach call in array array[
    'taken:public.admin_add_market_place($1, ''test-road'', ''left'', null, 90001, 2, 33.5, 133.5015, 180, 2)',
    'far:public.admin_add_market_place($1, ''test-road'', ''left'', null, null, null, 33.5002, 133.5015, 180, 2)',
    'far:public.admin_add_market_place($1, ''test-road'', ''left'', null, null, null, 33.5, 133.5023, 180, 2)',
    'invalid:public.admin_add_market_place($1, ''no-road'', ''left'', null, null, null, 33.5, 133.5015, 180, 2)',
    'invalid:public.admin_add_market_place($1, ''test-road'', null, null, null, null, 33.5, 133.5015, 180, 2)',
    'invalid:public.admin_add_market_place($1, ''test-road'', ''left'', $2, null, null, 33.5, 133.5015, 180, 2)',
    'invalid:public.admin_add_market_place($1, ''test-road'', ''left'', null, null, 1, 33.5, 133.5015, 180, 2)',
    'invalid:public.admin_add_market_place($1, ''test-road'', ''left'', null, null, null, ''NaN'', 133.5015, 180, 2)',
    'taken:public.admin_set_market_place_address($1, $2, null, null, 90001, null)',
    'taken:public.admin_set_market_place_address($1, $2, null, null, 90001, 2)',
    'stale:public.admin_set_market_place_address($1, $2, 5, null, 90002, null)',
    'invalid:public.admin_set_market_place_address($1, $2, null, null, 0, null)',
    'invalid:public.admin_set_market_place_address($1, $2, null, null, 100000, null)',
    'invalid:public.admin_set_market_place_address($1, $2, null, null, null, 1)',
    'missing:public.admin_set_market_place_address($2, $2, null, null, 90002, null)',
    'stale:public.admin_delete_market_place($1, $2, 5, null)',
    'missing:public.admin_delete_market_place($2, $2, null, null)'] loop
    execute 'select ' || split_part(call, ':', 2) into r using m, b;
    if r ->> 'status' is distinct from split_part(call, ':', 1) then raise exception '% gave %', call, r; end if;
  end loop;
  -- 位置の記録が通らないときは、場所も残さない
  begin
    perform public.admin_add_market_place(m, 'test-road', 'left', null, null, null, 33.5, 133.5015, 360, 2);
    raise exception 'accepted a wrong facing';
  exception when check_violation then null;
  end;
  if (select version from public.map_layout_version) <> v or (select count(*) from public.admin_audit_logs) <> logs
    or (select count(*) from public.market_locations) <> places then raise exception 'refused writes left rows'; end if;

  -- 番号を付ける・変える・外す。ほかの市の同じ番号とは重ならない
  insert into public.market_locations (market_id, store_number, latitude, longitude, official_number) values (other, 999, 33.5, 133.5, 90002);
  if public.admin_set_market_place_address(m, b, null, null, 90002, null) ->> 'status' <> 'ok'
    or public.admin_set_market_place_address(m, b, 90002, null, 90002, 7) ->> 'status' <> 'ok'
    or public.admin_set_market_place_address(m, b, 90002, 7, null, null) ->> 'status' <> 'ok' then raise exception 'address'; end if;
  if not exists (select 1 from public.admin_audit_logs where target_id = b::text and action = 'market_place_address' and details like '住所番号 90002 → 90002-7%') then raise exception 'address audit'; end if;

  -- 空いている場所が上限に達していたら、足せない
  insert into public.system_settings (key, value) values ('map', '{"maxUnassignedShopMarkers": 1}');
  if public.admin_add_market_place(m, 'test-road', 'left', null, null, null, 33.5, 133.5015, 180, 2) ->> 'status' <> 'full' then raise exception 'limit'; end if;

  -- 使われたことのある場所は消せない
  insert into public.vendors (id, shop_name) values (shop, '試しの店');
  insert into public.location_assignments (location_id, vendor_id, market_date) values (a, shop, '2026-11-01');
  if public.admin_delete_market_place(m, a, 90001, 2) ->> 'status' <> 'used' then raise exception 'deleted a used place'; end if;
  insert into public.field_shop_locations (vendor_id, marker_id) values (shop, b);
  if public.admin_delete_market_place(m, b, null, null) ->> 'status' <> 'used' then raise exception 'deleted a linked place'; end if;
  delete from public.field_shop_locations where vendor_id = shop;
  update public.market_locations set place_name = '試しの場所' where id = b;
  if public.admin_delete_market_place(m, b, null, null) ->> 'status' <> 'used' then raise exception 'deleted a named place'; end if;
  update public.market_locations set place_name = null where id = b;
  select version into v from public.map_layout_version;
  if public.admin_delete_market_place(m, b, null, null) ->> 'status' <> 'ok' then raise exception 'delete'; end if;
  if exists (select 1 from public.market_locations where id = b) or not exists (select 1 from public.stall_positions where location_id = b)
    or (select version from public.map_layout_version) <> v + 1
    or not exists (select 1 from public.admin_audit_logs where target_id = b::text and action = 'market_place_delete') then raise exception 'after delete'; end if;
end $$;
rollback;
