-- Independent of current market contents, never write a live schedule.
begin;
do $$
declare
  m uuid := gen_random_uuid();
  v uuid := gen_random_uuid();
  loc uuid := gen_random_uuid();
  actor_id uuid := gen_random_uuid();
  snapshot jsonb;
begin
  if has_table_privilege('authenticated','public.stall_measurements','SELECT')
    or has_function_privilege('anon','public.stall_measurement_state(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.record_stall_measurement(uuid,uuid,integer,jsonb)','EXECUTE')
    then raise exception 'measurement permissions'; end if;
  insert into public.stall_measurements(actor,kind,market_id,vendor_id,width_mm,depth_mm)
    values (actor_id,'request',m,v,2000,1500);
  insert into public.stall_measurements(actor,kind,market_id,market_date,vendor_id,location_id,assignment_revision,width_mm,depth_mm)
    values (actor_id,'allocation',m,current_date,v,loc,1,2000,1500);
  insert into public.stall_measurements(actor,kind,market_id,vendor_id,width_mm,depth_mm)
    values (actor_id,'request',m,v,2500,1500);
  snapshot := public.stall_measurement_state(m);
  if jsonb_array_length(snapshot->'items')<>2 or
    not (snapshot->'items' @> '[{"kind":"allocation","width_mm":2000},{"kind":"request","width_mm":2500}]'::jsonb)
    or (select count(*) from public.stall_measurements where market_id=m)<>3
    then raise exception 'history lost'; end if;
  begin
    insert into public.stall_measurements(actor,kind,market_id,vendor_id,width_mm,depth_mm)
      values (actor_id,'request',m,v,0,1500);
    raise exception 'zero accepted';
  exception when check_violation then null;
  end;
end $$;

-- 16桁以上の座標を持つ区画も、画面が読んだ値（15桁）で実測を記録できる。動かした後の古い座標は拒否する。
do $$
declare
  m uuid := (select id from public.markets where slug='nichiyo');
  loc uuid := gen_random_uuid();
  body jsonb;
  ver integer;
  result jsonb;
begin
  insert into public.market_locations(id,market_id,store_number,latitude,longitude)
    values (loc,m,(select coalesce(max(store_number),0)+1 from public.market_locations),33.56213585125751234,133.54162804348512345);
  select coalesce(max(version),0) into ver from public.stall_measurements where market_id=m;
  select jsonb_build_object('kind','site','location',loc,'width',2500,'depth',1500,'bearing',90,'clearance','verified',
    'latitude',latitude::numeric,'longitude',longitude::numeric) into body from public.market_locations where id=loc;
  if (body->>'longitude')::float8 = (select longitude from public.market_locations where id=loc) then raise exception 'fixture is not rounded'; end if;
  result := public.record_stall_measurement(m,gen_random_uuid(),ver,body);
  if result->>'status' <> 'ok' then raise exception 'rounded position rejected: %', result; end if;
  select max(version) into ver from public.stall_measurements where market_id=m;
  update public.market_locations set longitude=longitude+0.000001 where id=loc;
  result := public.record_stall_measurement(m,gen_random_uuid(),ver,body);
  if result->>'status' <> 'stale' then raise exception 'moved position accepted: %', result; end if;
end $$;
rollback;
