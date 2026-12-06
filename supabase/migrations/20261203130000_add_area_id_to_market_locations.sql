-- 出店位置（マーカー）の丁目を、市の丁目（market_areas）への参照 area_id で持つ。
-- 段階の PR-1: 列を足し、既存の district（丁目の名前）から埋める。
-- district は残す（書き込みと読み取りは PR-2 / PR-3 で切り替える）。
-- 市と丁目の名前が一致しない行は area_id が null のまま（件数は下の NOTICE で確認できる）。

alter table public.market_locations
  add column if not exists area_id uuid references public.market_areas(id) on delete set null;

comment on column public.market_locations.area_id is '丁目（市の market_areas）への参照。正本は area_id。district は移行中の旧表記。';

create index if not exists market_locations_area_id_idx on public.market_locations(area_id);

-- 既存分を埋める: 同じ市で、丁目の名前（label）が district と一致する行だけ。
update public.market_locations ml
set area_id = a.id
from public.market_areas a
where ml.area_id is null
  and ml.district is not null
  and a.market_id = ml.market_id
  and a.label = ml.district;

do $$
declare
  v_unmatched integer;
begin
  select count(*) into v_unmatched
  from public.market_locations
  where area_id is null and district is not null;
  if v_unmatched > 0 then
    raise notice 'market_locations.area_id: 丁目が一致しない行が % 件あります（district は残してある）', v_unmatched;
  end if;
end $$;
