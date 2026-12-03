-- 出店位置（マーカー）の番号 marker_code（例: su299）を追加する。
-- 既存の店番 store_number は残す（読む側を切り替えてから、後の段階で消す）。
-- 市ごとの接頭語 markets.marker_prefix を持ち、接頭語 ＋ 店番（3 桁にゼロ埋め、例: su005）を marker_code にする。店番が 1〜999 の範囲外なら null。
-- 接頭語がない市（木曜市など）の marker_code は null のまま。接頭語は市の初期値だけ入れる（日曜市 = su）。
-- 一意制約と番号の範囲は次の段階（PR-10）で付ける。
-- 注意: 市の marker_prefix を後から変えても、既存の marker_code は自動では直らない（トリガーは店番・市の変更時だけ動く）。
-- 接頭語を変えるときは、この migration の埋め戻しの update を同じ形で流し直す。

alter table public.markets
  add column if not exists marker_prefix text
  check (marker_prefix is null or marker_prefix ~ '^[a-z]{2}$');

comment on column public.markets.marker_prefix is '出店位置の番号の接頭語（例: su）。null の市は marker_code を持たない。';

update public.markets set marker_prefix = 'su' where slug = 'nichiyo' and marker_prefix is null;

alter table public.market_locations
  add column if not exists marker_code text;

comment on column public.market_locations.marker_code is '出店位置の番号（接頭語 ＋ 店番を 3 桁にゼロ埋め、例: su005、su299）。市の marker_prefix から自動で入る。';

-- 既存分を埋める（接頭語のある市の行だけ）。
update public.market_locations ml
set marker_code = m.marker_prefix || lpad(ml.store_number::text, 3, '0')
from public.markets m
where m.id = ml.market_id
  and m.marker_prefix is not null
  and ml.store_number between 1 and 999
  and ml.marker_code is distinct from (m.marker_prefix || lpad(ml.store_number::text, 3, '0'));

-- 以後の登録・更新でも、store_number か市が変わったら marker_code を自動で合わせる。
-- 既存の RPC（マップ編集の保存など）は marker_code を書かないため、トリガーで二重にならないようにする。
create or replace function public.sync_market_location_marker_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text;
begin
  select m.marker_prefix into v_prefix
  from public.markets m
  where m.id = new.market_id;

  new.marker_code := case
    when v_prefix is null or new.store_number is null
      or new.store_number not between 1 and 999 then null
    else v_prefix || lpad(new.store_number::text, 3, '0')
  end;
  return new;
end;
$$;

revoke execute on function public.sync_market_location_marker_code() from public, anon, authenticated;

drop trigger if exists market_locations_sync_marker_code on public.market_locations;
create trigger market_locations_sync_marker_code
  before insert or update of store_number, market_id on public.market_locations
  for each row execute function public.sync_market_location_marker_code();
