-- 地図編集の保存（save_map_layout）が、読み込んだときの版と今の版が違えば断り、
-- 保存・復元のたびに版を1つ進めることを確かめる（2026-12 のリポジトリ監査 B-06）。
-- 来訪者・ログインユーザーが版の表と中身の関数（*_core）に触れないことも確かめる。
-- テストは1つのトランザクションの中で行い、最後に取り消す。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/map_layout_optimistic_lock.sql

begin;

do $privileges$
begin
  if has_table_privilege('anon', 'public.map_layout_version', 'select')
    or has_table_privilege('authenticated', 'public.map_layout_version', 'select') then
    raise exception 'map_layout_version を anon / authenticated が読めます';
  end if;
  if has_function_privilege('anon', 'public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint, jsonb, jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint, jsonb, jsonb)', 'execute') then
    raise exception 'save_map_layout を anon / authenticated が呼べます';
  end if;
  if has_function_privilege('anon', 'public.restore_map_layout_snapshot(jsonb, jsonb, jsonb, jsonb, jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.restore_map_layout_snapshot(jsonb, jsonb, jsonb, jsonb, jsonb)', 'execute') then
    raise exception 'restore_map_layout_snapshot を anon / authenticated が呼べます';
  end if;
  if has_function_privilege('anon', 'public.save_map_layout_core(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.save_map_layout_core(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)', 'execute')
    or has_function_privilege('anon', 'public.restore_map_layout_snapshot_core(jsonb, jsonb, jsonb, jsonb, jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.restore_map_layout_snapshot_core(jsonb, jsonb, jsonb, jsonb, jsonb)', 'execute') then
    raise exception '中身の関数（*_core）を anon / authenticated が呼べます';
  end if;
  if has_function_privilege('service_role', 'public.save_map_layout_core(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)', 'execute')
    or has_function_privilege('service_role', 'public.restore_map_layout_snapshot_core(jsonb, jsonb, jsonb, jsonb, jsonb)', 'execute') then
    raise exception '中身の関数（*_core）を service_role が直接呼べます（版の照合を飛ばせてしまう）';
  end if;
  -- 外側の関数が、のちのマイグレーションの create or replace で中身ごと置き換えられていないか
  -- （復元は元の関数と引数が同じなので、置き換えられると版が進まなくなる）
  if pg_get_functiondef('public.restore_map_layout_snapshot(jsonb, jsonb, jsonb, jsonb, jsonb)'::regprocedure) not like '%map_layout_version%'
    or pg_get_functiondef('public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint, jsonb, jsonb)'::regprocedure) not like '%map_layout_version%' then
    raise exception '保存・復元の外側の関数が版を扱っていません。中身を直すときは *_core を create or replace してください';
  end if;
  -- 古い 11 引数の save_map_layout が残っていると、版を送らない呼び出しがそちらに流れる
  if to_regprocedure('public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)') is not null then
    raise exception '版を受け取らない save_map_layout が残っています';
  end if;
  if to_regprocedure('public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint)') is not null then
    raise exception 'スナップショット・道と市の対応を受け取らない save_map_layout が残っています';
  end if;
end
$privileges$;

do $lock$
declare
  v_before bigint;
  v_after bigint;
  v_result jsonb;
  v_failed boolean := false;
begin
  select version into v_before from public.map_layout_version where id;
  if v_before is null then
    raise exception 'map_layout_version の行がありません';
  end if;

  -- 何も変えない保存（道は書かない・区画や建物は空）。今の版を送れば通り、版が1つ進む
  v_result := public.save_map_layout(
    false, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, '[]'::jsonb, v_before
  );
  select version into v_after from public.map_layout_version where id;
  if v_after <> v_before + 1 then
    raise exception '保存のあとに版が進んでいません（前: %, 後: %）', v_before, v_after;
  end if;
  if (v_result->>'layoutVersion')::bigint is distinct from v_after then
    raise exception '保存の戻り値の版が違います: %', v_result;
  end if;

  -- 古い版（保存前に読み込んだ版）のままの保存は断る
  begin
    perform public.save_map_layout(
      false, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
      '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, '[]'::jsonb, v_before
    );
  exception when others then
    if sqlerrm like '%map_layout_stale%' then
      v_failed := true;
    else
      raise;
    end if;
  end;
  if not v_failed then
    raise exception '古い版での保存が通りました';
  end if;
  select version into v_before from public.map_layout_version where id;
  if v_before <> v_after then
    raise exception '断った保存で版が進みました';
  end if;

  -- 版を送らない（古いコードの）保存は、照合せずに通る
  perform public.save_map_layout(
    false, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null
  );
  select version into v_after from public.map_layout_version where id;
  if v_after <> v_before + 1 then
    raise exception '版を送らない保存で版が進んでいません';
  end if;
end
$lock$;

-- 同じ版から2つの保存が来たとき、先の保存だけが通り、断られた側のスナップショットと
-- 道と市の対応が残らないこと（どちらも save_map_layout の中で、版の照合のあとに書く）
do $side_effects$
declare
  v_version bigint;
  v_market uuid;
  v_snapshots_before bigint;
  v_snapshots_after bigint;
  v_failed boolean := false;
  v_road_markets text[];
begin
  insert into public.markets (slug, name, weekday) values ('olck-test', '楽観ロックの確認用', 4)
  returning id into v_market;
  insert into public.map_roads (id, name) values ('olck-test-road', '楽観ロックの確認用の道');

  select version into v_version from public.map_layout_version where id;
  select count(*) into v_snapshots_before from public.map_layout_snapshots;

  -- 先の保存: 確認用の市を道に足し、スナップショットを残す
  perform public.save_map_layout(
    false, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, '[]'::jsonb, v_version,
    jsonb_build_array(jsonb_build_object(
      'road_id', 'olck-test-road',
      'market_ids', jsonb_build_array(public.default_market_id(), v_market)
    )),
    jsonb_build_object(
      'shops_json', '[]'::jsonb, 'landmarks_json', '[]'::jsonb, 'route_json', '[]'::jsonb,
      'route_config_json', '{}'::jsonb, 'roads_json', '[]'::jsonb, 'summary', '{"probe": "first"}'::jsonb
    )
  );
  select count(*) into v_snapshots_after from public.map_layout_snapshots;
  if v_snapshots_after <> v_snapshots_before + 1 then
    raise exception '通った保存のスナップショットが残っていません';
  end if;
  if not exists (select 1 from public.map_road_markets where road_id = 'olck-test-road' and market_id = v_market) then
    raise exception '通った保存で道と市の対応が足されていません';
  end if;

  -- 後の保存: 同じ（古い）版から、確認用の市を外そうとする。断られ、何も残らない
  begin
    perform public.save_map_layout(
      false, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
      '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, '[]'::jsonb, v_version,
      jsonb_build_array(jsonb_build_object(
        'road_id', 'olck-test-road',
        'market_ids', jsonb_build_array(public.default_market_id())
      )),
      jsonb_build_object(
        'shops_json', '[]'::jsonb, 'landmarks_json', '[]'::jsonb, 'route_json', '[]'::jsonb,
        'route_config_json', '{}'::jsonb, 'roads_json', '[]'::jsonb, 'summary', '{"probe": "stale"}'::jsonb
      )
    );
  exception when others then
    if sqlerrm like '%map_layout_stale%' then
      v_failed := true;
    else
      raise;
    end if;
  end;
  if not v_failed then
    raise exception '同じ版からの2つ目の保存が通りました';
  end if;
  if exists (select 1 from public.map_layout_snapshots where summary->>'probe' = 'stale') then
    raise exception '断られた保存のスナップショットが残っています';
  end if;
  if not exists (select 1 from public.map_road_markets where road_id = 'olck-test-road' and market_id = v_market) then
    raise exception '断られた保存が、先の保存の道と市の対応を外しました';
  end if;

  -- 新しい版からなら、送った一覧に揃う（一覧に無い市の対応は外れる）
  select version into v_version from public.map_layout_version where id;
  perform public.save_map_layout(
    false, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, '[]'::jsonb, v_version,
    jsonb_build_array(jsonb_build_object(
      'road_id', 'olck-test-road',
      'market_ids', jsonb_build_array(public.default_market_id())
    )),
    null
  );
  select array_agg(market_id::text order by market_id) into v_road_markets
  from public.map_road_markets where road_id = 'olck-test-road';
  if v_road_markets is distinct from array[public.default_market_id()::text] then
    raise exception '道と市の対応が送った一覧に揃っていません: %', v_road_markets;
  end if;
end
$side_effects$;

rollback;
