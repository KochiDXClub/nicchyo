-- 出店位置の番号 marker_no が、店番から切り離されて動くことを確かめる。
--
-- 1. 新規の行は、その市で空いている番号（1〜999）が振られる。
-- 2. 店番を変えても marker_no は変わらない。
-- 3. 番号は市の中で一意（インデックスで守る）。
--    テストは1つのトランザクションの中で行い、最後に取り消す。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/market_location_marker_code.sql

do $uniq$
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'market_locations_market_marker_no_key') then
    raise exception 'marker_no の一意インデックスがありません';
  end if;
end
$uniq$;

do $check$
declare
  v_nichiyo uuid;
  v_before integer;
  v_no integer;
begin
  select id into v_nichiyo from public.markets where slug = 'nichiyo';

  -- 新規: 空いている番号が振られる
  insert into public.market_locations (store_number, latitude, longitude, district, market_id)
  values (995, 33.56, 133.53, '一丁目', v_nichiyo)
  returning marker_no into v_no;
  if v_no is null or v_no < 1 or v_no > 999 then
    raise exception '新規の marker_no が範囲外です: %', v_no;
  end if;

  -- 店番の変更では番号が動かない
  select marker_no into v_before from public.market_locations where store_number = 995;
  update public.market_locations set store_number = 994 where store_number = 995;
  select marker_no into v_no from public.market_locations where store_number = 994;
  if v_no is distinct from v_before then
    raise exception '店番の変更で marker_no が動きました: % → %', v_before, v_no;
  end if;

  raise exception 'check_rollback';
exception
  when others then
    if sqlerrm <> 'check_rollback' then
      raise;
    end if;
end
$check$;
