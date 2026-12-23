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
rollback;
