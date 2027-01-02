-- 3D スタジオから管理者が位置を記録する入口：今のロールでの認可と、操作の記録。最後に全部を取り消す。
begin;
do $$
declare
  fn text := 'public.admin_record_stall_position(uuid,uuid,bigint,double precision,double precision,integer,text,double precision)';
  m uuid := (select id from public.markets where slug = 'nichiyo');
  loc uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  boss_login uuid := gen_random_uuid();
  guest_login uuid := gen_random_uuid();
  who uuid;
  wrong text;
  r jsonb;
  first_version bigint;
  logged record;
begin
  if has_function_privilege('anon', fn, 'EXECUTE') or has_function_privilege('service_role', fn, 'EXECUTE')
    or not has_function_privilege('authenticated', fn, 'EXECUTE') then raise exception 'permissions'; end if;

  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
    (boss, 'boss@example.test', '{"role":"admin"}', '{}'),
    -- 本人が書き換えられる user_metadata に admin と書いても、通らない
    (guest, 'guest@example.test', '{"role":"moderator"}', '{"role":"admin"}');
  insert into auth.sessions (id, user_id) values (boss_login, boss), (guest_login, guest);
  insert into public.market_locations (id, market_id, store_number, latitude, longitude)
    values (loc, m, (select coalesce(max(store_number), 0) + 1 from public.market_locations), 33.5616, 133.5385);

  -- 管理者でない人、ログインしていない人、トークンには admin と残っているが今は違う人
  foreach who in array array[guest, null, gen_random_uuid()] loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'session_id', guest_login, 'role', 'authenticated', 'app_metadata', jsonb_build_object('role', 'admin'))::text, true);
    begin
      set local role authenticated;
      perform public.admin_record_stall_position(m, loc, null, 33.56155, 133.5385, 180, 'pin', 1);
      raise exception 'not refused: %', who;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', boss, 'session_id', boss_login, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.admin_record_stall_position(m, loc, null, 33.56155, 133.5385, 180, 'pin', 1);
  if r ->> 'status' <> 'ok' then raise exception 'admin: %', r; end if;
  first_version := (r ->> 'version')::bigint;
  r := public.admin_record_stall_position(m, loc, null, 33.5615, 133.5385, 180, 'pin', 1);
  if r ->> 'status' <> 'stale' then raise exception 'overwrote a newer position: %', r; end if;
  reset role;

  if (select count(*) from public.stall_positions where location_id = loc and actor = boss) <> 1 then raise exception 'rows'; end if;
  select * into strict logged from public.admin_audit_logs where target_id = loc::text;
  if logged.actor_id <> boss or logged.actor_email <> 'boss@example.test' or logged.action <> 'stall_position_record'
    or logged.target_name is null or logged.details not like '%33.561550, 133.538500%' then raise exception 'audit: %', logged; end if;

  -- この入口は API の入力の検査を通らないので、範囲は DB の制約で断る
  foreach wrong in array array['null, 133.5385, 180, ''pin'', 1', '33.5615, 133.5385, 360, ''pin'', 1', '33.5615, 133.5385, 180, ''gps'', 1', '33.5615, 133.5385, 180, ''pin'', ''NaN'''] loop
    begin
      set local role authenticated;
      execute format('select public.admin_record_stall_position(%L, %L, %L, %s)', m, loc, first_version, wrong);
      raise exception 'accepted: %', wrong using errcode = 'P0001';
    exception when check_violation or not_null_violation then null;
    end;
    reset role;
  end loop;

  -- 停止中の人、消した人、ログアウトした人は、トークンが残っていても通らない
  foreach wrong in array array['update auth.users set banned_until = now() + interval ''1 day'' where id = $1',
    'update auth.users set banned_until = null, deleted_at = now() where id = $1',
    'with back as (update auth.users set deleted_at = null where id = $1) delete from auth.sessions where user_id = $1'] loop
    execute wrong using boss;
    begin
      set local role authenticated;
      perform public.admin_record_stall_position(m, loc, first_version, 33.5615, 133.5385, 180, 'pin', 1);
      raise exception 'not refused: %', wrong;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  if (select count(*) from public.stall_positions where location_id = loc) <> 1
    or (select count(*) from public.admin_audit_logs where target_id = loc::text) <> 1 then raise exception 'refused writes left rows'; end if;
end $$;
rollback;
