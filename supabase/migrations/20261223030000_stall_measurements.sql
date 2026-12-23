-- Private append-only measurements. IDs are historical references, so removing a
-- point in a layout restore neither deletes this record nor blocks the restore.
create table public.stall_measurements (
  version integer generated always as identity primary key,
  recorded_at timestamptz not null default now(),
  actor uuid not null,
  kind text not null check (kind in ('request','site','allocation')),
  market_id uuid not null,
  market_date date,
  location_id uuid,
  vendor_id uuid,
  assignment_revision bigint,
  width_mm integer,
  depth_mm integer,
  bearing integer check (bearing between 0 and 179),
  latitude double precision,
  longitude double precision,
  clearance text check (clearance in ('unknown','blocked','verified')),
  check ((width_mm is null and depth_mm is null) or
    (width_mm is not null and depth_mm is not null and width_mm between 100 and 30000 and depth_mm between 100 and 30000)),
  check (case kind
    when 'request' then vendor_id is not null and location_id is null and assignment_revision is null
    when 'site' then vendor_id is null and location_id is not null and market_date is null and assignment_revision is null and clearance is not null
    when 'allocation' then location_id is not null and market_date is not null and assignment_revision is not null
    else false end)
);
create index stall_measurements_market_idx on public.stall_measurements(market_id,version desc);
alter table public.stall_measurements enable row level security;
revoke all on public.stall_measurements from public,anon,authenticated,service_role;
grant select on public.stall_measurements to service_role;

-- Read current measurements, never the actor or a previous version's dimensions.
create function public.stall_measurement_state(p_market uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('version',coalesce(max(version),0),'items',coalesce(jsonb_agg(to_jsonb(s)-'actor'),'[]'::jsonb))
  from (
    select distinct on (kind,location_id,market_date,case when kind='request' then vendor_id end) *
    from public.stall_measurements where market_id=p_market
    order by kind,location_id,market_date,case when kind='request' then vendor_id end,version desc
  ) s
$$;
revoke all on function public.stall_measurement_state(uuid) from public,anon,authenticated;
grant execute on function public.stall_measurement_state(uuid) to service_role;

-- Only the validated service API calls this function. Serialize measurements
-- within a market and bind any size to the revision returned by the existing write.
create function public.record_stall_measurement(p_market uuid,p_actor uuid,p_version integer,p_body jsonb) returns jsonb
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
    or not exists(select 1 from public.markets where id=p_market and slug='nichiyo')
    then return '{"status":"stale"}'; end if;
  if loc is not null then
    select latitude,longitude into lat,lng from public.market_locations where id=loc and market_id=p_market for update;
    if not found then return '{"status":"missing"}'; end if;
    -- 画面が読む座標は15桁に丸められて届く。numeric への変換で両方を同じ桁にそろえて比べる。
    if (k='site' or (p_body->>'width') is not null) and (lat::numeric is distinct from (p_body->>'latitude')::float8::numeric
      or lng::numeric is distinct from (p_body->>'longitude')::float8::numeric) then return '{"status":"stale"}'; end if;
  end if;
  if k='request' and not exists(select 1 from public.vendors where id=vendor) then return '{"status":"missing"}'; end if;
  if d is not null and (d < (now() at time zone 'Asia/Tokyo')::date or extract(dow from d)<>0
    or exists(select 1 from public.market_days where market_id=p_market and market_date=d and status in ('cancelled','closed')))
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
revoke all on function public.record_stall_measurement(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.record_stall_measurement(uuid,uuid,integer,jsonb) to service_role;
