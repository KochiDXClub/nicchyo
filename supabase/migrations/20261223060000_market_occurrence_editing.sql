-- 開催回ごとの指定と寸法記録を、日曜市の固定から「市と開催回」へ広げる。
-- 繰り返しの規則は従来どおり市の開催曜日だけ。曜日外の日は、その市に特別開催の記録がある
-- ときだけ、その日の指定（出店する店・休み）を保存できる。既存の行は変更しない。

-- その市が、その日に開催されるか。開催曜日は中止・休市の記録が無ければ開催、曜日外は特別開催だけ。
create or replace function public.market_is_held_on(p_market uuid, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.markets m
    left join public.market_days d on d.market_id = m.id and d.market_date = p_date
    where m.id = p_market and p_date is not null
      and case when extract(dow from p_date) = m.weekday
        then coalesce(d.status,'open') in ('open','special')
        else d.status = 'special' end
  )
$$;
revoke all on function public.market_is_held_on(uuid,date) from public,anon,authenticated;
grant execute on function public.market_is_held_on(uuid,date) to service_role;

-- 日別指定を持てる日。休市の日の指定は従来どおり残せる（表示側が休市を優先する）。
create or replace function public.market_override_date_allowed(p_location uuid, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.market_day_matches_location(p_location,p_date) or exists (
    select 1 from public.market_locations l
    where l.id = p_location and public.market_is_held_on(l.market_id,p_date)
  )
$$;
revoke all on function public.market_override_date_allowed(uuid,date) from public,anon,authenticated;
grant execute on function public.market_override_date_allowed(uuid,date) to service_role;

create or replace function public.assert_market_override_weekday() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.market_override_date_allowed(new.location_id, new.market_date) then
    raise exception '日付が市の開催日と合いません' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- 日付の判定だけを差し替える。版の確認・行ロックは従来と同じ。
CREATE OR REPLACE FUNCTION public.set_market_place_override(p_location uuid, p_date date, p_membership uuid, p_action text, p_expected bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_current bigint;
begin
  if p_location is null or p_date is null or not public.market_override_date_allowed(p_location, p_date) or p_action is null or p_action not in ('set','clear') then
    return jsonb_build_object('status','invalid');
  end if;
  perform 1 from public.market_locations where id = p_location for update;
  if not found then return jsonb_build_object('status','location_missing'); end if;
  select revision into v_current from public.market_place_schedule_overrides
    where location_id = p_location and market_date = p_date for update;
  if v_current is distinct from p_expected then return jsonb_build_object('status','stale'); end if;
  if p_action = 'clear' and p_membership is not null then return jsonb_build_object('status','invalid'); end if;
  -- 登録終了の更新と直列化し、確認後に終了日が変わる競合を防ぐ。
  if p_action = 'set' and p_membership is not null then
    perform 1 from public.market_place_memberships where id = p_membership for share;
  end if;
  if p_action = 'set' and p_membership is not null and not exists (
    select 1 from public.market_place_memberships m
      join public.market_place_membership_periods p on p.membership_id = m.id
    where m.id = p_membership and m.location_id = p_location
      and p.starts_on <= p_date and (p.ends_on is null or p.ends_on >= p_date)
  ) then return jsonb_build_object('status','membership_inactive'); end if;
  -- 解除も行を残し、削除後の再登録による版番号の巻き戻りを防ぐ。
  insert into public.market_place_schedule_overrides(location_id,market_date,membership_id,updated_at,is_cleared)
    values (p_location,p_date,p_membership,clock_timestamp(),p_action = 'clear')
    on conflict (location_id,market_date) do update set membership_id = excluded.membership_id, updated_at = excluded.updated_at,
      revision = public.market_place_schedule_overrides.revision + 1, is_cleared = excluded.is_cleared;
  return jsonb_build_object('status','ok');
end $function$;

-- 寸法の版とロックは市ごと。別の市の保存では版が進まない。
create or replace function public.record_stall_measurement(p_market uuid,p_actor uuid,p_version integer,p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k text := p_body->>'kind';
  loc uuid := (p_body->>'location')::uuid;
  vendor uuid := (p_body->>'vendor')::uuid;
  d date := (p_body->>'date')::date;
  member uuid := (p_body->>'membershipId')::uuid;
  rev bigint;
  lat double precision;
  lng double precision;
  result jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('stall-measurement'),hashtext(p_market::text));
  if (select coalesce(max(version),0) from public.stall_measurements where market_id=p_market) is distinct from p_version
    or not exists(select 1 from public.markets where id=p_market)
    then return '{"status":"stale"}'; end if;
  if loc is not null then
    select latitude,longitude into lat,lng from public.market_locations where id=loc and market_id=p_market for update;
    if not found then return '{"status":"missing"}'; end if;
    -- 画面が読む座標は15桁に丸められて届く。numeric への変換で両方を同じ桁にそろえて比べる。
    if (k='site' or (p_body->>'width') is not null) and (lat::numeric is distinct from (p_body->>'latitude')::float8::numeric
      or lng::numeric is distinct from (p_body->>'longitude')::float8::numeric) then return '{"status":"stale"}'; end if;
  end if;
  if k='request' and not exists(select 1 from public.vendors where id=vendor) then return '{"status":"missing"}'; end if;
  if d is not null and (d < (now() at time zone 'Asia/Tokyo')::date or not public.market_is_held_on(p_market,d))
    then return '{"status":"closed"}'; end if;
  if k='allocation' then
    if member is not null then
      select vendor_id into vendor from public.market_place_memberships where id=member and location_id=loc;
      if not found or exists (
        select 1 from public.market_place_schedule_overrides o
        join public.market_place_memberships m on m.id=o.membership_id
        join public.market_locations l on l.id=o.location_id
        where o.market_date=d and o.location_id<>loc and not o.is_cleared and l.market_id=p_market and m.vendor_id=vendor
      ) then return '{"status":"conflict"}'; end if;
    end if;
    result := public.set_market_place_override(loc,d,member,p_body->>'mode',(p_body->>'expected')::bigint);
    if result->>'status' is distinct from 'ok' then return result; end if;
    select revision into rev from public.market_place_schedule_overrides where location_id=loc and market_date=d;
  end if;
  insert into public.stall_measurements(actor,kind,market_id,market_date,location_id,vendor_id,assignment_revision,
    width_mm,depth_mm,bearing,latitude,longitude,clearance)
  values (p_actor,k,p_market,d,loc,vendor,rev,(p_body->>'width')::integer,(p_body->>'depth')::integer,
    (p_body->>'bearing')::integer,lat,lng,p_body->>'clearance');
  return '{"status":"ok"}';
end $$;
