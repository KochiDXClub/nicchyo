-- 出店意向の丁目を、市の丁目（market_areas）の id（area_id）でも持つ（PR-6・二重書き）。
-- 正本はまだ chome（1〜7）のまま。読み取りは PR-6b で area_id に切り替える。
-- chome の番号と日曜市の丁目名（一丁目〜七丁目）の対応は、移行のための固定の対応（PR-26・27 で消す）。

alter table public.vendor_intention_responses
  add column if not exists area_id uuid references public.market_areas(id) on delete set null;

-- 既存分: 日曜市の丁目名で対応を引く（名前が変わった丁目は対応が無く null のまま）
update public.vendor_intention_responses r
set area_id = a.id
from public.market_areas a
join public.markets m on m.id = a.market_id and m.slug = 'nichiyo'
where a.label = (array['一丁目','二丁目','三丁目','四丁目','五丁目','六丁目','七丁目'])[r.chome]
  and r.area_id is distinct from a.id;

-- 新しい行・丁目の変更は、chome から area_id を決める（二重書き）
create or replace function public.sync_vendor_intention_area_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.chome is distinct from old.chome or new.area_id is null then
    select a.id into new.area_id
    from public.market_areas a
    join public.markets m on m.id = a.market_id and m.slug = 'nichiyo'
    where a.label = (array['一丁目','二丁目','三丁目','四丁目','五丁目','六丁目','七丁目'])[new.chome]
    limit 1;
  end if;
  return new;
end;
$$;

drop trigger if exists vendor_intention_responses_sync_area_id on public.vendor_intention_responses;
create trigger vendor_intention_responses_sync_area_id
  before insert or update of chome, area_id on public.vendor_intention_responses
  for each row execute function public.sync_vendor_intention_area_id();

create index if not exists vendor_intention_responses_area_idx
  on public.vendor_intention_responses (season_year, area_id);

comment on column public.vendor_intention_responses.area_id is '出店したい丁目（市の丁目 market_areas の id）。chome から二重書きする。';
