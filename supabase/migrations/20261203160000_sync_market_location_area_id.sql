-- 出店位置の丁目を area_id と district の二重書きにする（PR-2）。
-- 今の書き込み（地図編集の保存など）は district だけを書くので、ここで district の変化に合わせて
-- area_id を同じ市の丁目（market_areas）から決める。読み取りはまだ district のまま（PR-3 で切り替える）。
-- 丁目の名前が市の丁目に無いときは area_id を null にする（district は残す）。
-- area_id だけを書いた場合は触らない（area_id を正本にする切り替えは PR-3 以降）。

create or replace function public.sync_market_location_area_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT'
     or new.district is distinct from old.district
     or new.market_id is distinct from old.market_id then
    if new.district is null then
      new.area_id := null;
    else
      select a.id into new.area_id
      from public.market_areas a
      where a.market_id = new.market_id
        and a.label = new.district
      limit 1;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists market_locations_sync_area_id on public.market_locations;
create trigger market_locations_sync_area_id
  before insert or update of district, market_id on public.market_locations
  for each row execute function public.sync_market_location_area_id();

-- 既存分を揃える（PR-1 で埋めた後に district が変わった行の取りこぼし対策）
update public.market_locations ml
set area_id = a.id
from public.market_areas a
where a.market_id = ml.market_id
  and a.label = ml.district
  and ml.area_id is distinct from a.id;
