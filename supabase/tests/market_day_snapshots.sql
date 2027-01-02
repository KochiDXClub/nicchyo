-- 開催日の出店の写し: 権限、版の追加、二重保存の防止、店の削除で明細が消えること。最後に戻す。
begin;
insert into public.vendors (id, shop_name) values
  ('12345678-4234-4234-a234-123456780011','写しの店A'),
  ('12345678-4234-4234-a234-123456780012','写しの店B');

do $$
declare
  a uuid := '12345678-4234-4234-a234-123456780011';
  b uuid := '12345678-4234-4234-a234-123456780012';
  m uuid := (select id from public.markets where slug = 'nichiyo');
  shops jsonb;
  t text;
begin
  foreach t in array array['public.market_day_snapshots','public.market_day_snapshot_shops'] loop
    if not (select relrowsecurity from pg_class where oid = t::regclass)
      or has_table_privilege('anon', t, 'select,insert,update,delete')
      or has_table_privilege('authenticated', t, 'select,insert,update,delete')
      or not has_table_privilege('service_role', t, 'select')
      or not has_table_privilege('service_role', t, 'insert')
      or has_table_privilege('service_role', t, 'update,delete,truncate')
    then raise exception 'snapshot privileges differ from intended scope: %', t; end if;
  end loop;
  if has_function_privilege('anon', 'public.save_market_day_snapshot(uuid,date,boolean,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.save_market_day_snapshot(uuid,date,boolean,jsonb)', 'execute')
  then raise exception 'snapshot function is callable by visitors'; end if;

  shops := jsonb_build_array(
    jsonb_build_object('vendor_id', a, 'shop_name', '写しの店A', 'location_id', gen_random_uuid(), 'latitude', 33.56, 'longitude', 133.53,
      'placement', 'schedule', 'attendance', 'confirmed', 'products', '[{"name":"文旦","price":300}]'::jsonb),
    jsonb_build_object('vendor_id', b, 'shop_name', '写しの店B', 'attendance', 'confirmed', 'products', '[]'::jsonb));

  set local role service_role;
  if public.save_market_day_snapshot(m, '2026-12-20', false, shops) is distinct from 1 then raise exception 'first version'; end if;
  if public.save_market_day_snapshot(m, '2026-12-20', false, shops) is not null then raise exception 'saved twice'; end if;
  if public.save_market_day_snapshot(m, '2026-12-20', true, shops) is distinct from 2 then raise exception 'recapture did not add a version'; end if;

  -- 場所があるのに根拠が無い行は受けない。明細が失敗したら見出しも残さない
  begin
    perform public.save_market_day_snapshot(m, '2026-12-13', false, jsonb_build_array(
      jsonb_build_object('vendor_id', a, 'location_id', gen_random_uuid(), 'latitude', 33.56, 'longitude', 133.53, 'attendance', 'confirmed', 'products', '[]'::jsonb)));
    raise exception 'placement without a source was accepted';
  exception when check_violation then null;
  end;
  if exists (select 1 from public.market_day_snapshots where market_id = m and market_date = '2026-12-13') then raise exception 'header left behind'; end if;
  reset role;

  delete from public.vendors where id = a;
  if exists (select 1 from public.market_day_snapshot_shops where vendor_id = a) then raise exception 'deleted shop kept in snapshots'; end if;
  if (select array_agg(shop_count order by version) from public.market_day_snapshots where market_id = m and market_date = '2026-12-20') is distinct from array[2,2]
  then raise exception 'shop_count changed'; end if;
end $$;
rollback;
