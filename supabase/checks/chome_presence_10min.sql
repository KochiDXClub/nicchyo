-- chome_presence_10min（丁目ごとの混み具合の 10 分件数、#1069 PR-8）の権限と集計を確かめる。
--   - anon / authenticated は、表も view も読めず・表に直接書けず、関数も実行できない
--   - 同じ 10 分・同じ丁目は 1 行に数え、10 分の境目と丁目が違えば別の行になる
--   - 丁目の値は 1〜7 / outside / unknown に限られる
--   - RLS が有効
--   - view は、共通の基準（analytics_publish_min_count）を下げても 10 件に届かない行を出さない
--   - 削除は「90 日より前」かつ「基準に届かない」行だけを消す
-- 作った行はすべて rollback で消える。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/chome_presence_10min.sql

begin;

-- 共通の基準を 2 に下げても、この表の下限 10 が効くことを確かめる（このトランザクションの中だけ）
delete from public.system_settings where key = 'analytics_publish_min_count';
insert into public.system_settings (key, value) values ('analytics_publish_min_count', '2'::jsonb);
delete from public.chome_presence_10min;

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.chome_presence_10min'::regclass) then
    raise exception 'RLS is disabled on chome_presence_10min';
  end if;
end $$;

-- ── anon / authenticated: 読めない・書けない・呼べない ──────────────────
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    begin
      perform 1 from public.chome_presence_10min;
      raise exception '% could select chome_presence_10min', r;
    exception when insufficient_privilege then null; end;
    begin
      perform 1 from public.chome_presence_10min_public;
      raise exception '% could select chome_presence_10min_public', r;
    exception when insufficient_privilege then null; end;
    begin
      insert into public.chome_presence_10min (slot, area, count) values (now(), '1', 1);
      raise exception '% could insert into chome_presence_10min', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.increment_chome_presence_10min('1');
      raise exception '% could execute increment_chome_presence_10min', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.purge_chome_presence_10min(90);
      raise exception '% could execute purge_chome_presence_10min', r;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;

-- ── service_role: 数える ──────────────────────────────────────────────
set local role service_role;
-- 10:00:00 と 10:09:59 は同じ枠、10:10:00 は次の枠
select public.increment_chome_presence_10min('3', '2026-12-20 10:00:00+09');
select public.increment_chome_presence_10min('3', '2026-12-20 10:09:59+09');
select public.increment_chome_presence_10min('3', '2026-12-20 10:10:00+09');
-- 同じ枠でも丁目が違えば別の行
select public.increment_chome_presence_10min('outside', '2026-12-20 10:05:00+09');
-- p_at を省いた呼び出し（API と同じ形）
select public.increment_chome_presence_10min('unknown');

do $$
declare
  n integer;
begin
  select count into n from public.chome_presence_10min where slot = '2026-12-20 10:00:00+09' and area = '3';
  if n is distinct from 2 then
    raise exception 'same 10 minutes and area should count 2, got %', n;
  end if;

  select count into n from public.chome_presence_10min where slot = '2026-12-20 10:10:00+09' and area = '3';
  if n is distinct from 1 then
    raise exception '10:10:00 should start the next slot with count 1, got %', n;
  end if;

  if not exists (
    select 1 from public.chome_presence_10min
    where area = 'unknown' and slot <= now() and slot > now() - interval '10 minutes'
      and extract(second from slot) = 0 and extract(minute from slot)::integer % 10 = 0
  ) then
    raise exception 'default p_at should use the current 10-minute slot';
  end if;

  if (select count(*) from public.chome_presence_10min) <> 4 then
    raise exception 'expected 4 rows, got %', (select count(*) from public.chome_presence_10min);
  end if;

  -- 決めた区分以外は断られる
  begin
    perform public.increment_chome_presence_10min('8');
    raise exception 'unknown area was accepted';
  exception when check_violation then null; end;
end $$;
reset role;

-- ── view と削除: 10 件に届いた行だけを出し、届かない古い行だけを消す ──────
delete from public.chome_presence_10min;
insert into public.chome_presence_10min (slot, area, count) values
  (now() - interval '91 days', '1', 9),   -- 消える
  (now() - interval '91 days', '2', 10),  -- 10 件に届いているので残る
  (now() - interval '89 days', '1', 9);   -- まだ 90 日たっていないので残る

set local role service_role;
do $$
declare
  deleted bigint;
begin
  if (select count(*) from public.chome_presence_10min_public) <> 1
     or not exists (select 1 from public.chome_presence_10min_public where area = '2' and count = 10) then
    raise exception 'public view should show only the row with 10 or more';
  end if;

  select public.purge_chome_presence_10min() into deleted;
  if deleted <> 1 then
    raise exception 'purge should delete only the old row under the threshold, deleted %', deleted;
  end if;
  if exists (select 1 from public.chome_presence_10min where area = '1' and slot < now() - interval '90 days') then
    raise exception 'old row under the threshold should be gone';
  end if;
end $$;
reset role;

rollback;
