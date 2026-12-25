-- 出店位置（マーカー）の番号 marker_no（1〜999 の整数）を追加する。
-- 接頭語は市の markets.marker_prefix（日曜市は su）に持つ。画面の表示「su005」は、接頭語と 3 桁の番号から組み立てる。
-- 既存の店番 store_number は残す。marker_no は店番と同じ値で、範囲（1〜999）の外は null。
-- 一意制約は次の段階（PR-10）で付ける。

alter table public.markets
  add column if not exists marker_prefix text
  check (marker_prefix is null or marker_prefix ~ '^[a-z]{2}$');

comment on column public.markets.marker_prefix is '出店位置の番号の接頭語（例: su）。null の市は番号を表示しない。';

update public.markets set marker_prefix = 'su' where slug = 'nichiyo' and marker_prefix is null;

alter table public.market_locations
  add column if not exists marker_no integer
  check (marker_no is null or marker_no between 1 and 999);

comment on column public.market_locations.marker_no is '出店位置の番号（1〜999）。表示は市の marker_prefix ＋ 3 桁（例: su005）。店番 store_number と同じ値で、範囲外は null。';

-- 既存分を埋める（範囲内の店番だけ）。
update public.market_locations
set marker_no = store_number
where store_number between 1 and 999
  and marker_no is distinct from store_number;

-- 以後の登録・店番の変更でも、marker_no を店番に合わせる。既存の RPC は marker_no を書かないため、トリガーで合わせる。
create or replace function public.sync_market_location_marker_no()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.marker_no := case when new.store_number between 1 and 999 then new.store_number else null end;
  return new;
end;
$$;

revoke execute on function public.sync_market_location_marker_no() from public, anon, authenticated;

drop trigger if exists market_locations_sync_marker_code on public.market_locations;
drop trigger if exists market_locations_sync_marker_no on public.market_locations;
create trigger market_locations_sync_marker_no
  before insert or update of store_number on public.market_locations
  for each row execute function public.sync_market_location_marker_no();
