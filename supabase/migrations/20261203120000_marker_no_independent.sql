-- 出店位置の番号 marker_no を、店番 store_number から切り離す。
-- 既存の行は、今の番号（店番と同じ値）をそのまま引き継ぐ（変更しない）。
-- 以後、新しいマーカーには、その市で空いている最小の番号（1〜999）を自動で振る。
-- 店番を変えても marker_no は動かない。番号の順番は意味を持たず、一意であることだけを保証する。

drop trigger if exists market_locations_sync_marker_no on public.market_locations;
drop function if exists public.sync_market_location_marker_no();

create or replace function public.assign_market_location_marker_no()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_free integer;
begin
  -- 番号を指定しない新規の行だけ、空いている最小の番号を振る。
  if new.marker_no is not null then
    return new;
  end if;

  select g.n into v_free
  from generate_series(1, 999) as g(n)
  where not exists (
    select 1 from public.market_locations ml
    where ml.market_id = new.market_id and ml.marker_no = g.n
  )
  order by g.n
  limit 1;

  if v_free is null then
    raise exception 'marker_no_exhausted' using errcode = 'P0001';
  end if;

  new.marker_no := v_free;
  return new;
end;
$$;

revoke execute on function public.assign_market_location_marker_no() from public, anon, authenticated;

create trigger market_locations_assign_marker_no
  before insert on public.market_locations
  for each row execute function public.assign_market_location_marker_no();
