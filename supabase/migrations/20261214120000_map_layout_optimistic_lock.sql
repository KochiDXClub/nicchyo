-- 地図編集の保存に楽観ロック（版の照合）を足す（2026-12 のリポジトリ監査 B-06）。
--
-- 問題: 地図編集の保存（save_map_layout）は、道の点（map_route_points）を全部消してから入れ直す。
--   2人が同時に編集すると、古い画面のまま保存した人の道の一覧で、先に保存した人の道の変更が黙って消える。
--   保存は1つのトランザクションだが、トランザクションは「古い内容をもとにした保存か」までは見ない。
--
-- やり方:
--   1. 地図の版を1行だけ持つ表 map_layout_version を作る。
--   2. 今の save_map_layout / restore_map_layout_snapshot を *_core に名前を変え、同じ名前の外側の関数をかぶせる。
--      外側の関数は、版の行をロックして照合し（save だけ）、中身（*_core）を呼び、版を1つ進める。
--      すべて1回の呼び出し＝1つのトランザクションの中で行うので、ほぼ同時に保存しても、すり抜けない。
--   3. 画面は、読み込んだときの版を送る。版が違えば 'map_layout_stale' で断る（API が 409 にする）。
--
-- これ以降、保存・復元の中身を直すときは save_map_layout_core / restore_map_layout_snapshot_core を
-- create or replace する（外側の save_map_layout を 11 引数で create or replace すると、別の関数が増えてしまう）。
--
-- 対象外: 版を進めるのは、地図編集の保存と復元だけ。ほかの管理画面（丁目の設定など）が market_locations・
--   map_roads・map_road_markets を直接書いても版は進まないので、開いたままの地図編集からの保存は照合なしで上書きしうる。
--   道の点（全置換で消える）を書くのは地図編集だけなので、B-06 の「道の変更が黙って消える」はこれで防げる。
--
-- 後方互換: p_expected_version は既定値 null。null なら照合しない（このマイグレーションの適用直後、
--   まだ版を送らない古いコードが動いていても保存できるようにするため）。新しい API は必ず送る。
--
-- 破壊的な文: なし（関数は DROP せず名前を変える。REVOKE は新しく作った関数・表への既定の権限を外すだけ）。
-- 冪等: 表・行は if not exists / on conflict、名前の変更は *_core が無いときだけ、関数は create or replace。

-- ① 地図の版（1行だけ）
create table if not exists public.map_layout_version (
  id boolean primary key default true check (id),
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.map_layout_version (id, version) values (true, 0) on conflict (id) do nothing;

-- 管理 API（service_role）だけが読む。来訪者・ログインユーザーには見せない
alter table public.map_layout_version enable row level security;
revoke all on table public.map_layout_version from public, anon, authenticated;
grant select on table public.map_layout_version to service_role;

-- ② 今の関数を *_core に名前を変える（2回目の適用では何もしない）
do $rename$
begin
  if to_regprocedure('public.save_map_layout_core(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)') is null then
    alter function public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
      rename to save_map_layout_core;
  end if;
  if to_regprocedure('public.restore_map_layout_snapshot_core(jsonb, jsonb, jsonb, jsonb, jsonb)') is null then
    alter function public.restore_map_layout_snapshot(jsonb, jsonb, jsonb, jsonb, jsonb)
      rename to restore_map_layout_snapshot_core;
  end if;
end
$rename$;

-- 中身は外側の関数からだけ呼ぶ（外側は SECURITY DEFINER なので、所有者の権限で呼べる）
revoke execute on function public.save_map_layout_core(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated, service_role;
revoke execute on function public.restore_map_layout_snapshot_core(jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated, service_role;

-- ③ 保存: 版を照合してから中身を呼び、版を進める
create or replace function public.save_map_layout(
  p_save_roads             boolean,
  p_roads                  jsonb,
  p_points                 jsonb,
  p_removed_road_ids       jsonb,
  p_shops                  jsonb,
  p_shop_positions         jsonb,
  p_deleted_location_ids   jsonb,
  p_landmarks              jsonb,
  p_deleted_landmark_keys  jsonb,
  p_route_config           jsonb,
  p_vendors                jsonb default '[]'::jsonb,
  -- 画面が読み込んだときの版。null なら照合しない（古いコードとの互換のため）
  p_expected_version       bigint default null
)
-- 中身の戻り値（createdVendors）に、保存後の版（layoutVersion）を足して返す
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current bigint;
  v_result jsonb;
begin
  -- 版の行をロックする。ほかの保存・復元は、この保存が終わるまでここで待つ
  select version into v_current from public.map_layout_version where id for update;
  if v_current is null then
    raise exception 'map_layout_version_missing';
  end if;
  if p_expected_version is not null and v_current <> p_expected_version then
    raise exception 'map_layout_stale';
  end if;

  v_result := public.save_map_layout_core(
    p_save_roads, p_roads, p_points, p_removed_road_ids, p_shops, p_shop_positions,
    p_deleted_location_ids, p_landmarks, p_deleted_landmark_keys, p_route_config, p_vendors
  );

  update public.map_layout_version set version = version + 1, updated_at = now()
  where id
  returning version into v_current;

  return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('layoutVersion', v_current);
end;
$$;

-- ④ 復元: スナップショットへ戻すのは「わざと上書きする」操作なので照合はしないが、版は進める
--    （復元の前に開いていた画面からの保存を断るため）
create or replace function public.restore_map_layout_snapshot(
  p_shops        jsonb,
  p_landmarks    jsonb,
  p_route_points jsonb,
  p_route_config jsonb,
  p_roads        jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.map_layout_version where id for update;
  perform public.restore_map_layout_snapshot_core(p_shops, p_landmarks, p_route_points, p_route_config, p_roads);
  update public.map_layout_version set version = version + 1, updated_at = now() where id;
end;
$$;

-- Supabase は public の新しい関数に、既定の権限で anon / authenticated の EXECUTE を付ける。個別に外す
revoke execute on function public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint)
  from public, anon, authenticated;
grant execute on function public.save_map_layout(boolean, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, bigint)
  to service_role;
revoke execute on function public.restore_map_layout_snapshot(jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.restore_map_layout_snapshot(jsonb, jsonb, jsonb, jsonb, jsonb)
  to service_role;
