-- 出店位置の番号 marker_no が店番と合い、トリガーで追従することを確かめる。
-- 表示の「su005」は画面側で組み立てる（市の marker_prefix ＋ 3 桁）。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/market_location_marker_code.sql

-- 一意制約と形式の制約が付いていることを確かめる（PR-10）。
do $uniq$
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'market_locations_market_marker_code_key') then
    raise exception 'marker_code の一意インデックスがありません';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'market_locations_marker_code_format') then
    raise exception 'marker_code の形式の制約がありません';
  end if;
end
$uniq$;

do $check$
declare
  v_bad integer;
  v_nichiyo uuid;
  v_no integer;
begin
  select count(*) into v_bad
  from public.market_locations
  where store_number between 1 and 999
    and marker_no is distinct from store_number;
  if v_bad > 0 then
    raise exception 'marker_no が店番と合っていない行が % 件あります', v_bad;
  end if;

  select id into v_nichiyo from public.markets where slug = 'nichiyo';

  -- 新規・店番の変更に追従する（テストは最後に取り消す）
  insert into public.market_locations (store_number, latitude, longitude, district, market_id)
  values (995, 33.56, 133.53, '一丁目', v_nichiyo);
  select marker_no into v_no from public.market_locations where store_number = 995;
  if v_no is distinct from 995 then
    raise exception '新規の marker_no が 995 になりません: %', v_no;
  end if;

  update public.market_locations set store_number = 994 where store_number = 995;
  select marker_no into v_no from public.market_locations where store_number = 994;
  if v_no is distinct from 994 then
    raise exception '店番の変更後の marker_no が 994 になりません: %', v_no;
  end if;

  -- 範囲外の店番は null
  update public.market_locations set store_number = 1000 where store_number = 994;
  select marker_no into v_no from public.market_locations where store_number = 1000;
  if v_no is not null then
    raise exception '範囲外の店番の marker_no は null のはずです: %', v_no;
  end if;

  raise exception 'check_rollback';
exception
  when others then
    if sqlerrm <> 'check_rollback' then
      raise;
    end if;
end
$check$;
