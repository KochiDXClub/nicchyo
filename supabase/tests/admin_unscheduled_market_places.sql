-- 出店予定が一度も設定されていない場所の読み取り。最後に全部を取り消す。
begin;
do $$
declare
  fn text := 'public.admin_unscheduled_market_places(uuid)';
  m uuid := (select id from public.markets where slug = 'nichiyo');
  other uuid := (select id from public.markets where slug <> 'nichiyo' limit 1);
  boss uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  boss_login uuid := gen_random_uuid();
  guest_login uuid := gen_random_uuid();
  shop uuid := gen_random_uuid();
  names text[] := array['none', 'joined', 'assigned', 'rule', 'voided', 'day', 'closed', 'cleared', 'elsewhere'];
  name text;
  places jsonb := '{}';
  place uuid;
  member uuid;
  period uuid;
  found jsonb;
begin
  if has_function_privilege('anon', fn, 'EXECUTE') or has_function_privilege('service_role', fn, 'EXECUTE')
    or not has_function_privilege('authenticated', fn, 'EXECUTE') then raise exception 'permissions'; end if;
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
    (boss, 'boss@example.test', '{"role":"admin"}', '{}'), (guest, 'guest@example.test', '{"role":"moderator"}', '{"role":"admin"}');
  insert into auth.sessions (id, user_id) values (boss_login, boss), (guest_login, guest);
  insert into public.vendors (id, shop_name) values (shop, '試しの店');

  foreach name in array names loop
    insert into public.market_locations (market_id, store_number, latitude, longitude)
      values (case name when 'elsewhere' then other else m end,
        (select n from generate_series(1, 999) n where not exists (select 1 from public.market_locations where store_number = n) order by n limit 1), 33.56, 133.53)
      returning id into place;
    places := places || jsonb_build_object(name, place);
    if name in ('joined', 'rule', 'voided', 'day') then
      insert into public.market_place_memberships (location_id, vendor_id) values (place, shop) returning id into member;
      insert into public.market_place_membership_periods (membership_id, starts_on) values (member, '2026-11-01') returning id into period;
    end if;
    if name in ('rule', 'voided') then
      insert into public.market_place_schedule_rules (membership_id, period_id, cadence, starts_on, voided_at)
        values (member, period, 'weekly', '2026-11-01', case name when 'voided' then now() end);
    elsif name = 'assigned' then
      insert into public.location_assignments (location_id, vendor_id, market_date) values (place, shop, '2026-11-01');
    elsif name in ('day', 'closed', 'cleared') then
      insert into public.market_place_schedule_overrides (location_id, market_date, membership_id, is_cleared)
        values (place, '2026-11-01', case name when 'day' then member end, name = 'cleared');
    end if;
  end loop;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', guest, 'session_id', guest_login, 'role', 'authenticated', 'app_metadata', '{"role":"admin"}'::jsonb)::text, true);
  begin
    set local role authenticated;
    perform public.admin_unscheduled_market_places(m);
    raise exception 'not refused';
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', boss, 'session_id', boss_login, 'role', 'authenticated')::text, true);
  set local role authenticated;
  found := public.admin_unscheduled_market_places(m);
  reset role;
  foreach name in array names loop
    if (found ? (places ->> name)) <> (name in ('none', 'joined', 'assigned')) then raise exception 'wrong: %', name; end if;
  end loop;
  if public.admin_unscheduled_market_places(gen_random_uuid()) <> '[]' then raise exception 'unknown market'; end if;
end $$;
rollback;
