-- 道は複数の市で使える。道と市の対応を中間テーブル（map_road_markets）に持つ（案A）。
-- map_roads.market_id は「主の市」として残す（既存の参照・表示が読んでいるため）。主の市は必ず中間テーブルに含まれる。
create table if not exists public.map_road_markets (
  road_id text not null references public.map_roads(id) on delete cascade,
  market_id uuid not null references public.markets(id) on delete restrict,
  primary key (road_id, market_id)
);
create index if not exists map_road_markets_market_id_idx on public.map_road_markets(market_id);

alter table public.map_road_markets enable row level security;

drop policy if exists "public read map_road_markets" on public.map_road_markets;
create policy "public read map_road_markets" on public.map_road_markets
  for select to anon, authenticated
  using (market_id in (select id from public.markets where is_public));

-- 既存の道は、今の主の市を対応として持つ
insert into public.map_road_markets (road_id, market_id)
select id, market_id from public.map_roads
on conflict do nothing;

-- 道を作ったら、主の市を対応に入れる
create or replace function public.map_roads_add_primary_market()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.map_road_markets (road_id, market_id) values (new.id, new.market_id)
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.map_roads_add_primary_market() from public, anon, authenticated;

drop trigger if exists map_roads_add_primary_market on public.map_roads;
create trigger map_roads_add_primary_market
after insert on public.map_roads
for each row execute function public.map_roads_add_primary_market();

-- 主の市を変えるときは、その市が対応に入っていなければ変えられない
create or replace function public.map_roads_check_primary_market()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.market_id is distinct from old.market_id and not exists (
    select 1 from public.map_road_markets where road_id = new.id and market_id = new.market_id
  ) then
    raise exception 'road_primary_market_not_in_road_markets' using errcode = '23503';
  end if;
  return new;
end;
$$;
revoke execute on function public.map_roads_check_primary_market() from public, anon, authenticated;

drop trigger if exists map_roads_check_primary_market on public.map_roads;
create trigger map_roads_check_primary_market
before update of market_id on public.map_roads
for each row execute function public.map_roads_check_primary_market();

-- 区画は、その道が対応している市にだけ置ける（外部キーで守る）。
-- 道が無い区画（road_id が null）は対象外。
alter table public.market_locations drop constraint if exists market_locations_road_market_fkey;
alter table public.market_locations
  add constraint market_locations_road_membership_fkey foreign key (road_id, market_id)
  references public.map_road_markets(road_id, market_id) on delete restrict;

-- 市を指定しない既存の保存・登録（既定の市のまま来る）は、道の主の市に寄せる。
create or replace function public.set_market_location_road_market()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- 市を指定しない（既定の日曜市のまま来た）区画は、道の主の市にそろえる。
  -- 市を明示したのに道が対応していなければ、そのまま外部キーで止める。
  if new.road_id is not null and new.market_id = public.default_market_id()
    and (tg_op = 'INSERT' or new.road_id is distinct from old.road_id or new.market_id is distinct from old.market_id)
    and not exists (select 1 from public.map_road_markets where road_id = new.road_id and market_id = new.market_id)
  then
    select market_id into new.market_id from public.map_roads where id = new.road_id;
  end if;
  if tg_op = 'UPDATE' and new.market_id is distinct from old.market_id and (
    exists (select 1 from public.market_place_memberships where location_id = old.id)
    or exists (select 1 from public.location_assignments where location_id = old.id)
  ) then
    raise exception 'market_location_market_has_history' using errcode = '23514';
  end if;
  return new;
end;
$$;
