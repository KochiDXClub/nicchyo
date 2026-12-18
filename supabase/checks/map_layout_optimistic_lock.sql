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
  if has_function_privilege('anon', 'public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint)', 'execute')
    or has_function_privilege('authenticated', 'public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint)', 'execute') then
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
    or pg_get_functiondef('public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint)'::regprocedure) not like '%map_layout_version%' then
    raise exception '保存・復元の外側の関数が版を扱っていません。中身を直すときは *_core を create or replace してください';
  end if;
  -- 古い 11 引数の save_map_layout が残っていると、版を送らない呼び出しがそちらに流れる
  if to_regprocedure('public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)') is not null then
    raise exception '版を受け取らない save_map_layout が残っています';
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

rollback;
