-- 出店位置の番号 marker_code（例: su299）が、市の接頭語と店番から正しく決まることを確かめる。
--
-- 1. 既存の行は、接頭語のある市なら marker_code = 接頭語 ＋ 店番（3 桁ゼロ埋め）になっている。
-- 2. 新規・店番の変更・市の変更で、トリガーが marker_code を合わせる（接頭語のない市は null）。
--    テストは1つのトランザクションの中で行い、最後に取り消す。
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
  v_mokuyo uuid;
  v_code text;
begin
  select count(*) into v_bad
  from public.market_locations ml
  join public.markets m on m.id = ml.market_id
  where m.marker_prefix is not null
    and ml.store_number between 1 and 999
    and ml.marker_code is distinct from (m.marker_prefix || lpad(ml.store_number::text, 3, '0'));
  if v_bad > 0 then
    raise exception 'marker_code が接頭語と店番に合っていない行が % 件あります', v_bad;
  end if;

  select id into v_nichiyo from public.markets where slug = 'nichiyo';
  select id into v_mokuyo from public.markets where slug = 'mokuyo';

  -- 新規（日曜市）
  insert into public.market_locations (store_number, latitude, longitude, district, market_id)
  values (995, 33.56, 133.53, '一丁目', v_nichiyo);
  select marker_code into v_code from public.market_locations where store_number = 995 and market_id = v_nichiyo;
  if v_code is distinct from 'su995' then
    raise exception '新規の marker_code が su995 になりません: %', v_code;
  end if;

  -- 店番の変更に追従する
  update public.market_locations set store_number = 994 where store_number = 995 and market_id = v_nichiyo;
  select marker_code into v_code from public.market_locations where store_number = 994 and market_id = v_nichiyo;
  if v_code is distinct from 'su994' then
    raise exception '店番の変更後の marker_code が su994 になりません: %', v_code;
  end if;

  -- 接頭語のない市へ移すと null
  update public.market_locations set market_id = v_mokuyo where store_number = 994 and market_id = v_nichiyo;
  select marker_code into v_code from public.market_locations where store_number = 994 and market_id = v_mokuyo;
  if v_code is not null then
    raise exception '接頭語のない市の marker_code は null のはずです: %', v_code;
  end if;

  -- 取り消して、テストの行を残さない
  raise exception 'check_rollback';
exception
  when others then
    if sqlerrm <> 'check_rollback' then
      raise;
    end if;
end
$check$;
