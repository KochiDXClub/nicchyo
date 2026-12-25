-- content_reaction_daily / content_view_daily（近況のハートと閲覧数、#1069 判断 G）の権限と数え方を確かめる。
--   - anon / authenticated は adjust_content_reaction / increment_content_view を実行できず、表に書けない
--   - anon は両方の表を読めない。authenticated は閲覧数の表を読めない
--   - どのクライアントのロール（service_role を含む）も表に直接は書けない。書き込みは関数だけ
--   - ハート: +1・+1・−1 で合計 1。合計 0 で外しても 0 のまま（負にしない）。p_delta は 1 か −1 だけ。投稿 ID は必須
--   - ハートを足せるのは公開中の投稿だけ（非表示・存在しない投稿は no_data_found）。外すのは非表示でも許す
--   - get_reaction_counts / get_view_counts は日ごとの件数の合計を返し、service_role だけが呼べる
--   - 押した日より後に外すと、その日の行は負になり、全日の合計は合う
--   - 日は日本時間: 土曜 23:30 UTC は日曜の day に入る
--   - お店の分析の権限があるメンバー（と代表者）は、自店の投稿のハートの行だけを読める。権限の無いメンバー・別の店舗には 0 行
--   - content_reaction_summary（出店者のハートの合計・この 1 週間）も同じ範囲だけを足す。anon は読めない
-- 作った行はすべて rollback で消える。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/content_counts_daily.sql

begin;

insert into auth.users (id, email) values
 ('ee200001-0000-4000-8000-000000000001', 'content-owner-a@example.invalid'),
 ('ee200001-0000-4000-8000-000000000002', 'content-analyst-a@example.invalid'),
 ('ee200001-0000-4000-8000-000000000003', 'content-member-a@example.invalid'),
 ('ee200001-0000-4000-8000-000000000004', 'content-owner-b@example.invalid');
insert into public.vendors (id, shop_name) values
 ('ee200002-0000-4000-8000-00000000000a', 'Content fixture A'),
 ('ee200002-0000-4000-8000-00000000000b', 'Content fixture B');
insert into public.shop_members (vendor_id, user_id, role, permissions) values
 ('ee200002-0000-4000-8000-00000000000a', 'ee200001-0000-4000-8000-000000000001', 'owner', '{}'),
 ('ee200002-0000-4000-8000-00000000000a', 'ee200001-0000-4000-8000-000000000002', 'member', '{analytics}'),
 ('ee200002-0000-4000-8000-00000000000a', 'ee200001-0000-4000-8000-000000000003', 'member', '{post}'),
 ('ee200002-0000-4000-8000-00000000000b', 'ee200001-0000-4000-8000-000000000004', 'owner', '{}');
insert into public.vendor_contents (id, vendor_id, expires_at, status) values
 ('ee200003-0000-4000-8000-00000000000a', 'ee200002-0000-4000-8000-00000000000a', now() + interval '1 day', 'active'),
 ('ee200003-0000-4000-8000-00000000000b', 'ee200002-0000-4000-8000-00000000000b', now() + interval '1 day', 'active'),
 ('ee200003-0000-4000-8000-00000000000c', 'ee200002-0000-4000-8000-00000000000a', now() + interval '1 day', 'hidden');

-- ── どのクライアントのロールも、表に直接は書けない（TRUNCATE は RLS では止まらないので権限で確かめる）──
-- service_role も直接は書けず、関数を通すだけ
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(r, 'public.content_reaction_daily', 'INSERT,UPDATE,DELETE,TRUNCATE')
       or has_table_privilege(r, 'public.content_view_daily', 'INSERT,UPDATE,DELETE,TRUNCATE') then
      raise exception '% has write privileges on the content count tables', r;
    end if;
  end loop;
end $$;

-- ── anon / authenticated: 呼べない・書けない ─────────────────────────────
do $$
declare
  r text;
  a constant uuid := 'ee200003-0000-4000-8000-00000000000a';
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    begin
      perform public.adjust_content_reaction(a, 1);
      raise exception '% could execute adjust_content_reaction', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.adjust_content_reaction(a, 1, now());
      raise exception '% could execute adjust_content_reaction with p_at', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.increment_content_view(a);
      raise exception '% could execute increment_content_view', r;
    exception when insufficient_privilege then null; end;
    begin
      insert into public.content_reaction_daily (day, vendor_content_id, count) values (current_date, a, 1);
      raise exception '% could insert into content_reaction_daily', r;
    exception when insufficient_privilege then null; end;
    begin
      update public.content_reaction_daily set count = count + 1;
      raise exception '% could update content_reaction_daily', r;
    exception when insufficient_privilege then null; end;
    begin
      delete from public.content_reaction_daily;
      raise exception '% could delete from content_reaction_daily', r;
    exception when insufficient_privilege then null; end;
    begin
      insert into public.content_view_daily (day, vendor_content_id, count) values (current_date, a, 1);
      raise exception '% could insert into content_view_daily', r;
    exception when insufficient_privilege then null; end;
    begin
      perform 1 from public.content_view_daily;
      raise exception '% could select content_view_daily', r;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;

  set local role anon;
  begin
    perform 1 from public.content_reaction_daily;
    raise exception 'anon could select content_reaction_daily';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.content_reaction_summary;
    raise exception 'anon could select content_reaction_summary';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

-- ── service_role: 数える ──────────────────────────────────────────────
-- 2026-11-21 は土曜。23:30 UTC = 2026-11-22（日）08:30 JST
set local role service_role;
do $$
declare
  a constant uuid := 'ee200003-0000-4000-8000-00000000000a';
  b constant uuid := 'ee200003-0000-4000-8000-00000000000b';
  n integer;
begin
  -- 合計 0 で外しても 0 のまま、行も作らない
  n := public.adjust_content_reaction(b, -1, '2026-11-21 23:30:00+00');
  if n is distinct from 0 or exists (select 1 from public.content_reaction_daily where vendor_content_id = b) then
    raise exception 'removing at total 0 should return 0 and write nothing, got %', n;
  end if;

  n := public.adjust_content_reaction(a, 1, '2026-11-21 23:30:00+00');
  if n is distinct from 1 then raise exception 'first +1 should return 1, got %', n; end if;
  n := public.adjust_content_reaction(a, 1, '2026-11-21 23:40:00+00');
  if n is distinct from 2 then raise exception 'second +1 should return 2, got %', n; end if;
  n := public.adjust_content_reaction(a, -1, '2026-11-21 23:50:00+00');
  if n is distinct from 1 then raise exception '-1 should return 1, got %', n; end if;

  -- JST の境目: 土曜 23:30 UTC は日曜の day
  select count into n from public.content_reaction_daily where vendor_content_id = a and day = '2026-11-22';
  if n is distinct from 1 then
    raise exception 'Saturday 23:30 UTC should land on Sunday 2026-11-22 (JST) with net 1, got %', n;
  end if;

  -- 翌週に外す: その日は −1、全日の合計は 0
  n := public.adjust_content_reaction(a, -1, '2026-11-29 01:00:00+00');
  if n is distinct from 0 then raise exception 'removing the last heart should return 0, got %', n; end if;
  select count into n from public.content_reaction_daily where vendor_content_id = a and day = '2026-11-29';
  if n is distinct from -1 then raise exception 'the day of removal should be -1, got %', n; end if;
  if (select sum(count) from public.content_reaction_daily where vendor_content_id = a) is distinct from 0 then
    raise exception 'sum over days should be 0';
  end if;
  -- さらに外しても負にしない
  n := public.adjust_content_reaction(a, -1);
  if n is distinct from 0 or (select sum(count) from public.content_reaction_daily where vendor_content_id = a) is distinct from 0 then
    raise exception 'removing below 0 should be ignored';
  end if;

  -- p_delta は 1 か −1 だけ
  begin
    perform public.adjust_content_reaction(a, 5);
    raise exception 'p_delta 5 was accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.adjust_content_reaction(a, null);
    raise exception 'p_delta null was accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.adjust_content_reaction(null, -1);
    raise exception 'p_content_id null was accepted';
  exception when invalid_parameter_value then null; end;

  -- 非表示の投稿には足せない。外すのは許す（合計 0 なので何も書かない）
  begin
    perform public.adjust_content_reaction('ee200003-0000-4000-8000-00000000000c', 1);
    raise exception '+1 on a hidden post was accepted';
  exception when no_data_found then null; end;
  if public.adjust_content_reaction('ee200003-0000-4000-8000-00000000000c', -1) is distinct from 0 then
    raise exception '-1 on a hidden post should be allowed and return 0';
  end if;
  -- 存在しない投稿にも足せない
  begin
    perform public.adjust_content_reaction('ee200003-0000-4000-8000-0000000000ff', 1);
    raise exception '+1 on a missing post was accepted';
  exception when no_data_found then null; end;

  -- 出店者の確認用に、A と B にハートを 1 つずつ残す（p_at を省いた API と同じ形）
  perform public.adjust_content_reaction(a, 1);
  perform public.adjust_content_reaction(b, 1);
  if not exists (
    select 1 from public.content_reaction_daily
    where vendor_content_id = b and day = (now() at time zone 'Asia/Tokyo')::date and count = 1
  ) then
    raise exception 'default p_at should use the current JST day';
  end if;

  -- 閲覧数: 同じ日に 2 回で 2、JST の境目
  perform public.increment_content_view(a, '2026-11-21 23:30:00+00');
  perform public.increment_content_view(a, '2026-11-22 03:00:00+00');
  perform public.increment_content_view(a);
  select count into n from public.content_view_daily where vendor_content_id = a and day = '2026-11-22';
  if n is distinct from 2 then raise exception 'two views on Sunday (JST) should count 2, got %', n; end if;
  if not exists (
    select 1 from public.content_view_daily
    where vendor_content_id = a and day = (now() at time zone 'Asia/Tokyo')::date
  ) then
    raise exception 'default p_at should use the current JST day for views';
  end if;

  -- 投稿ごとのハート数（get_reaction_counts）は日ごとの件数の合計を読む。ここまでで A も B も 1
  if (select cnt from public.get_reaction_counts(array[a]) ) is distinct from 1::bigint
     or (select cnt from public.get_reaction_counts(array[b]) ) is distinct from 1::bigint then
    raise exception 'get_reaction_counts should sum content_reaction_daily per post';
  end if;
  if exists (select 1 from public.get_reaction_counts(array['ee200003-0000-4000-8000-00000000000c'::uuid])) then
    raise exception 'a post without hearts should have no row';
  end if;

  -- 投稿ごとの閲覧数（get_view_counts）も日ごとの件数の合計。A は日曜に 2・今日に 1 で 3
  if (select cnt from public.get_view_counts(array[a])) is distinct from 3::bigint then
    raise exception 'get_view_counts should sum content_view_daily per post';
  end if;
end $$;
reset role;

-- get_reaction_counts / get_view_counts は service_role だけが呼べる
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    begin
      perform public.get_reaction_counts(array['ee200003-0000-4000-8000-00000000000a'::uuid]);
      raise exception '% could execute get_reaction_counts', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.get_view_counts(array['ee200003-0000-4000-8000-00000000000a'::uuid]);
      raise exception '% could execute get_view_counts', r;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;

-- ── authenticated: 自店の投稿のハートだけ ────────────────────────────────
-- お店の分析の権限があるメンバー（A）
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ee200001-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  if not exists (select 1 from public.content_reaction_daily)
     or exists (select 1 from public.content_reaction_daily where vendor_content_id <> 'ee200003-0000-4000-8000-00000000000a') then
    raise exception 'analytics member of A should see only A''s reaction rows';
  end if;
  -- A の投稿の合計は 1。日曜（2026-11-22・11-29）の分は 1 週間に入らず、今日の +1 だけが入る
  if (select total from public.content_reaction_summary) is distinct from 1
     or (select this_week from public.content_reaction_summary) is distinct from 1 then
    raise exception 'summary for A should be total 1 / this_week 1';
  end if;
end $$;
reset role;

-- 代表者（A）は permissions が空でも読める
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ee200001-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$ begin
  if not exists (select 1 from public.content_reaction_daily where vendor_content_id = 'ee200003-0000-4000-8000-00000000000a') then
    raise exception 'owner of A should see A''s reaction rows';
  end if;
end $$;
reset role;

-- お店の分析の権限が無いメンバー（A）は 0
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ee200001-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.content_reaction_daily) then
    raise exception 'member without analytics should see 0 reaction rows';
  end if;
  if (select total from public.content_reaction_summary) is distinct from 0 then
    raise exception 'member without analytics should get a 0 summary';
  end if;
end $$;
reset role;

-- 別の店舗（B）の代表者には A の行は 0（自店 B の行だけ）
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ee200001-0000-4000-8000-000000000004","role":"authenticated"}', true);
do $$ begin
  if not exists (select 1 from public.content_reaction_daily where vendor_content_id = 'ee200003-0000-4000-8000-00000000000b')
     or exists (select 1 from public.content_reaction_daily where vendor_content_id <> 'ee200003-0000-4000-8000-00000000000b') then
    raise exception 'owner of B should see only B''s reaction rows';
  end if;
end $$;
reset role;

rollback;
