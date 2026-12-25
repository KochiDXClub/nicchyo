-- shop_pair_weekly（続けて開かれた 2 店の週次件数、#1069 PR-5）の権限と集計を確かめる。
--   - anon / authenticated は、表も view も読めず・表に直接書けず、関数も実行できない
--   - (x, y) と (y, x) は同じ行に数えられ、vendor_a が小さい方になる
--   - (x, x) は何も書かない
--   - 週は日本時間の月曜始まり: 日曜 23:59 JST と 月曜 00:00 JST は別の週になる
--   - view は件数が基準（analytics_publish_min_count）に届かない組を出さない
-- 作った行はすべて rollback で消える。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/shop_pair_weekly.sql

begin;

-- 開発 DB に基準の設定が残っていても結果が変わらないよう、このトランザクションの中だけ 2 にする
delete from public.system_settings where key = 'analytics_publish_min_count';
insert into public.system_settings (key, value) values ('analytics_publish_min_count', '2'::jsonb);
delete from public.shop_pair_weekly;

insert into public.vendors (id, shop_name) values
 ('ee200002-0000-4000-8000-00000000000a', 'Pair fixture A'),
 ('ee200002-0000-4000-8000-00000000000b', 'Pair fixture B'),
 ('ee200002-0000-4000-8000-00000000000c', 'Pair fixture C');

-- ── anon / authenticated: 読めない・書けない・呼べない ──────────────────
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    begin
      perform 1 from public.shop_pair_weekly;
      raise exception '% could select shop_pair_weekly', r;
    exception when insufficient_privilege then null; end;
    begin
      perform 1 from public.shop_pair_weekly_public;
      raise exception '% could select shop_pair_weekly_public', r;
    exception when insufficient_privilege then null; end;
    begin
      insert into public.shop_pair_weekly (week, vendor_a, vendor_b, count)
      values (current_date, 'ee200002-0000-4000-8000-00000000000a', 'ee200002-0000-4000-8000-00000000000b', 1);
      raise exception '% could insert into shop_pair_weekly', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.increment_shop_pair_weekly('ee200002-0000-4000-8000-00000000000a', 'ee200002-0000-4000-8000-00000000000b');
      raise exception '% could execute increment_shop_pair_weekly', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.increment_shop_pair_weekly('ee200002-0000-4000-8000-00000000000a', 'ee200002-0000-4000-8000-00000000000b', now());
      raise exception '% could execute increment_shop_pair_weekly with p_at', r;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;

-- ── service_role: 数える ──────────────────────────────────────────────
-- 2026-11-29 は日曜。14:59 UTC = 23:59 JST（日曜）→ 2026-11-23 の週
--                    16:00 UTC = 01:00 JST（月曜）→ 2026-11-30 の週（UTC ではまだ日曜）
set local role service_role;
-- (A, B) と (B, A) は同じ組
select public.increment_shop_pair_weekly('ee200002-0000-4000-8000-00000000000a', 'ee200002-0000-4000-8000-00000000000b', '2026-11-29 14:00:00+00');
select public.increment_shop_pair_weekly('ee200002-0000-4000-8000-00000000000b', 'ee200002-0000-4000-8000-00000000000a', '2026-11-29 14:59:00+00');
-- 月曜 JST に入った 1 回は次の週
select public.increment_shop_pair_weekly('ee200002-0000-4000-8000-00000000000a', 'ee200002-0000-4000-8000-00000000000b', '2026-11-29 16:00:00+00');
-- (C, A) は 1 回だけ（基準の 2 に届かない）
select public.increment_shop_pair_weekly('ee200002-0000-4000-8000-00000000000c', 'ee200002-0000-4000-8000-00000000000a', '2026-11-29 14:00:00+00');
-- 同じ出店者どうしは書かない
select public.increment_shop_pair_weekly('ee200002-0000-4000-8000-00000000000a', 'ee200002-0000-4000-8000-00000000000a', '2026-11-29 14:00:00+00');
-- p_at を省いた呼び出し（API と同じ形）も数える
select public.increment_shop_pair_weekly('ee200002-0000-4000-8000-00000000000b', 'ee200002-0000-4000-8000-00000000000c');

do $$
declare
  a constant uuid := 'ee200002-0000-4000-8000-00000000000a';
  b constant uuid := 'ee200002-0000-4000-8000-00000000000b';
  c constant uuid := 'ee200002-0000-4000-8000-00000000000c';
  n integer;
begin
  select count into n from public.shop_pair_weekly where week = '2026-11-23' and vendor_a = a and vendor_b = b;
  if n is distinct from 2 then
    raise exception '(A,B) and (B,A) in the same JST week should count 2 in one row, got %', n;
  end if;

  select count into n from public.shop_pair_weekly where week = '2026-11-30' and vendor_a = a and vendor_b = b;
  if n is distinct from 1 then
    raise exception 'Monday 01:00 JST should start the next week with count 1, got %', n;
  end if;

  -- (C, A) は小さい方（A）が vendor_a
  select count into n from public.shop_pair_weekly where week = '2026-11-23' and vendor_a = a and vendor_b = c;
  if n is distinct from 1 then
    raise exception '(C,A) should be stored as (A,C) with count 1, got %', n;
  end if;

  if exists (select 1 from public.shop_pair_weekly where vendor_a = vendor_b) then
    raise exception 'same vendor pair should write nothing';
  end if;

  -- p_at を省くと今の日本時間の週（月曜）
  if not exists (
    select 1 from public.shop_pair_weekly
    where vendor_a = b and vendor_b = c
      and week = date_trunc('week', now() at time zone 'Asia/Tokyo')::date
      and extract(isodow from week) = 1
  ) then
    raise exception 'default p_at should use the current JST week starting Monday';
  end if;

  if (select count(*) from public.shop_pair_weekly) <> 4 then
    raise exception 'expected 4 rows, got %', (select count(*) from public.shop_pair_weekly);
  end if;

  -- 順番の制約は表で断られる（関数を通らない書き込み）
  begin
    insert into public.shop_pair_weekly (week, vendor_a, vendor_b) values ('2026-11-23', b, a);
    raise exception 'vendor_a > vendor_b was accepted';
  exception when check_violation then null; end;

  -- view は基準（2）に届いた組だけ
  if (select count(*) from public.shop_pair_weekly_public) <> 1
     or not exists (
       select 1 from public.shop_pair_weekly_public
       where week = '2026-11-23' and vendor_a = a and vendor_b = b and count = 2
     ) then
    raise exception 'public view should show only (A,B) of 2026-11-23';
  end if;
end $$;
reset role;

rollback;
