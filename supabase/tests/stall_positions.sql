-- 実際の位置の記録：権限、履歴、同時の保存、取り違えの防止。最後に全部を取り消す。
begin;
do $$
declare
  m uuid := (select id from public.markets where slug = 'nichiyo');
  loc uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  r jsonb;
  first_version bigint;
  now_at record;
begin
  if has_table_privilege('anon', 'public.stall_positions', 'SELECT')
    or has_table_privilege('authenticated', 'public.stall_positions', 'SELECT')
    or has_table_privilege('service_role', 'public.stall_positions', 'INSERT')
    or has_table_privilege('service_role', 'public.stall_positions', 'UPDATE')
    or has_table_privilege('service_role', 'public.stall_positions', 'DELETE')
    or has_function_privilege('anon', 'public.record_stall_position(uuid,uuid,uuid,bigint,double precision,double precision,integer,text,double precision)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.record_stall_position(uuid,uuid,uuid,bigint,double precision,double precision,integer,text,double precision)', 'EXECUTE')
    or not has_function_privilege('anon', 'public.current_stall_positions(uuid)', 'EXECUTE')
    then raise exception 'permissions'; end if;

  update public.markets set is_public = true where id = m;
  insert into public.market_locations (id, market_id, store_number, latitude, longitude)
    values (loc, m, (select coalesce(max(store_number), 0) + 1 from public.market_locations), 33.5616, 133.5385);

  r := public.record_stall_position(actor, m, loc, null, 33.56155, 133.5385, 180, 'pin', 1);
  if r->>'status' <> 'ok' then raise exception 'first: %', r; end if;
  first_version := (r->>'version')::bigint;
  r := public.record_stall_position(actor, m, loc, null, 33.5615, 133.5385, 180, 'pin', 1);
  if r->>'status' <> 'stale' then raise exception 'overwrote a newer position: %', r; end if;
  r := public.record_stall_position(actor, m, loc, first_version, 33.5626, 133.5385, 180, 'pin', 1);
  if r->>'status' <> 'far' then raise exception 'accepted 111m away: %', r; end if;
  r := public.record_stall_position(actor, gen_random_uuid(), loc, first_version, 33.5615, 133.5385, 180, 'pin', 1);
  if r->>'status' <> 'missing' then raise exception 'accepted another market: %', r; end if;
  r := public.record_stall_position(actor, m, loc, first_version, 33.56152, 133.5385, null, 'survey', 0.1);
  if r->>'status' <> 'ok' then raise exception 'second: %', r; end if;
  if (select count(*) from public.stall_positions where location_id = loc) <> 2 then raise exception 'history lost'; end if;

  set local role anon;
  select * into now_at from public.current_stall_positions(m) where location_id = loc;
  if now_at.method is distinct from 'survey' or now_at.latitude <> 33.56152 then raise exception 'not the latest: %', now_at; end if;
  reset role;

  update public.markets set is_public = false where id = m;
  set local role anon;
  if exists (select 1 from public.current_stall_positions(m)) then raise exception 'private market is readable'; end if;
  reset role;
end $$;
rollback;
