-- 市と開催回を区別した日別指定・寸法記録（20261223060000_market_occurrence_editing.sql）
-- 木曜市への保存が日曜市に影響しないこと、曜日外は特別開催の日だけ通ることを確かめる。最後に rollback する。
begin;
do $$
declare
  sun uuid := (select id from public.markets where slug='nichiyo');
  thu uuid := (select id from public.markets where slug='mokuyo');
  today date := (now() at time zone 'Asia/Tokyo')::date;
  sun_day date := today + 7 + (7 - extract(dow from today)::int) % 7;
  thu_day date := today + 7 + (11 - extract(dow from today)::int) % 7;
  extra date;
  actor uuid := gen_random_uuid();
  v uuid := gen_random_uuid();
  sun_loc uuid := gen_random_uuid();
  thu_loc uuid := gen_random_uuid();
  sun_member uuid := gen_random_uuid();
  thu_member uuid := gen_random_uuid();
  base integer := (select coalesce(max(store_number),0) from public.market_locations);
  sun_ver integer; thu_ver integer; r jsonb;
begin
  extra := thu_day + 1;
  delete from public.market_days where market_date in (sun_day,thu_day,extra);
  insert into public.market_locations(id,store_number,latitude,longitude,market_id)
    values (sun_loc,base+1,33.56,133.53,sun),(thu_loc,base+2,33.557,133.532,thu);
  insert into public.vendors(id,shop_name) values (v,'両市に出る店');
  insert into public.market_place_memberships(id,location_id,vendor_id) values (sun_member,sun_loc,v),(thu_member,thu_loc,v);
  insert into public.market_place_membership_periods(membership_id,starts_on) values (sun_member,today),(thu_member,today);
  sun_ver := (public.stall_measurement_state(sun)->>'version')::integer;
  thu_ver := (public.stall_measurement_state(thu)->>'version')::integer;

  -- 木曜市の希望寸法は、日曜市の版にも値にも出ない
  r := public.record_stall_measurement(thu,actor,thu_ver,jsonb_build_object('kind','request','vendor',v,'width',2000,'depth',1500));
  if r->>'status'<>'ok' then raise exception '木曜市の希望を保存できない: %',r; end if;
  if (public.stall_measurement_state(sun)->>'version')::integer<>sun_ver
    or public.stall_measurement_state(sun)->'items' @> jsonb_build_array(jsonb_build_object('vendor_id',v))
    then raise exception '木曜市の希望が日曜市に混ざった'; end if;
  thu_ver := (public.stall_measurement_state(thu)->>'version')::integer;

  -- 市と場所の食い違い、市と曜日の食い違いは保存しない
  r := public.record_stall_measurement(sun,actor,sun_ver,jsonb_build_object('kind','allocation','location',thu_loc,'date',sun_day,'membershipId',thu_member,'mode','set'));
  if r->>'status'<>'missing' then raise exception '日曜市の保存で木曜市の場所を変えられた: %',r; end if;
  r := public.record_stall_measurement(thu,actor,thu_ver,jsonb_build_object('kind','allocation','location',thu_loc,'date',sun_day,'membershipId',thu_member,'mode','set'));
  if r->>'status'<>'closed' then raise exception '木曜市に日曜の回を保存できた: %',r; end if;

  -- 同じ店でも、それぞれの市の回に出店できる。木曜市の保存で日曜市の版は進まない
  r := public.record_stall_measurement(thu,actor,thu_ver,jsonb_build_object('kind','allocation','location',thu_loc,'date',thu_day,'membershipId',thu_member,'mode','set'));
  if r->>'status'<>'ok' then raise exception '木曜市の回を保存できない: %',r; end if;
  r := public.record_stall_measurement(sun,actor,sun_ver,jsonb_build_object('kind','allocation','location',sun_loc,'date',sun_day,'membershipId',sun_member,'mode','set'));
  if r->>'status'<>'ok' then raise exception '木曜市の保存が日曜市の保存を妨げた: %',r; end if;

  -- 休市の回は保存しない。もう一方の市の休市は影響しない
  thu_ver := (public.stall_measurement_state(thu)->>'version')::integer;
  insert into public.market_days(market_id,market_date,status) values (sun,thu_day,'closed');
  r := public.record_stall_measurement(thu,actor,thu_ver,jsonb_build_object('kind','request','vendor',v,'date',thu_day,'width',2500,'depth',1500));
  if r->>'status'<>'ok' then raise exception '日曜市の休市が木曜市に影響した: %',r; end if;
  thu_ver := (public.stall_measurement_state(thu)->>'version')::integer;
  insert into public.market_days(market_id,market_date,status) values (thu,thu_day,'cancelled');
  r := public.record_stall_measurement(thu,actor,thu_ver,jsonb_build_object('kind','allocation','location',thu_loc,'date',thu_day,'mode','clear','expected',1));
  if r->>'status'<>'closed' then raise exception '中止の回を変えられた: %',r; end if;

  -- 曜日外は、その市の特別開催の日だけ通る
  if public.set_market_place_override(thu_loc,extra,thu_member,'set',null)->>'status'<>'invalid' then raise exception '特別開催でない日に指定できた'; end if;
  insert into public.market_days(market_id,market_date,status) values (thu,extra,'special');
  if public.set_market_place_override(sun_loc,extra,sun_member,'set',null)->>'status'<>'invalid' then raise exception '木曜市の特別開催が日曜市に影響した'; end if;
  if public.set_market_place_override(thu_loc,extra,thu_member,'set',null)->>'status'<>'ok' then raise exception '特別開催の日に指定できない'; end if;

  -- 関数は一般の権限から呼べない
  if has_function_privilege('authenticated','public.market_is_held_on(uuid,date)','EXECUTE')
    or has_function_privilege('anon','public.market_override_date_allowed(uuid,date)','EXECUTE')
    or has_function_privilege('authenticated','public.record_stall_measurement(uuid,uuid,integer,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.set_market_place_override(uuid,date,uuid,text,bigint)','EXECUTE')
    then raise exception '権限が広がっている'; end if;
end $$;
rollback;
