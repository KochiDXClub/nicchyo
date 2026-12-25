-- 来訪者（anon）・ログイン済みの一般ユーザーから、次のことができないことを確かめる。
--   - 掲載許可のない店舗に紐づく行を、公開 SELECT ポリシー（using (true) など）で読む
--   - reports / inquiries / product_search_logs に直接 INSERT する（書き込みは service_role の API 経由のみ）
--   - product_search_logs を直接 SELECT する（生の検索語に個人情報が入りうる。読み取りは service_role のみ）
--   - track_home_visit を直接呼んで来訪者統計を書き換える
-- location_assignments に直接書き込めないことも確かめる（ファイル末尾）。
-- あわせて、vendor_contents の公開ポリシーがマップ期限ではなく近況の公開期間を使うことを確かめる。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/public_read_and_insert_closed.sql

do $$
declare
  bad text;
begin
  -- 店舗に紐づく公開テーブルに、条件なし（true）の SELECT ポリシーを anon / authenticated / public へ向けて残さない
  select string_agg(format('%s.%s "%s"', schemaname, tablename, policyname), E'\n  ' order by tablename, policyname)
    into bad
  from pg_policies
  where schemaname = 'public'
    and tablename in ('vendor_contents', 'vendor_weekly_status', 'products', 'location_assignments')
    and cmd in ('SELECT', 'ALL')
    and permissive = 'PERMISSIVE'
    and (roles && array['public', 'anon', 'authenticated']::name[])
    and coalesce(qual, 'true') = 'true';
  if bad is not null then
    raise exception E'掲載許可のフィルタを迂回する公開 SELECT ポリシーが残っています:\n  %', bad;
  end if;

  -- 掲載許可のフィルタ（vendors で読める店舗だけ）が、公開の 2 テーブル（product_sales は 20261008110000 で削除）に掛かっている
  select string_agg(t.tablename, ', ')
    into bad
  from (values ('vendor_contents'), ('vendor_weekly_status')) as t(tablename)
  where not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public' and p.tablename = t.tablename
      and p.cmd = 'SELECT' and p.permissive = 'PERMISSIVE'
      and (p.roles && array['public', 'anon']::name[])
      and p.qual ~ 'FROM (public\.)?vendors'
  );
  if bad is not null then
    raise exception '公開 SELECT に「vendors で読める店舗だけ」の条件が無いテーブル: %', bad;
  end if;

  -- 行の可視性は従来の31日と同意済みの1年を判定する共通関数に委ねる。
  -- 両方の境界と公開/非公開の動作は supabase/tests/story_public_archive.sql で検証。
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'vendor_contents'
      and policyname = 'public can read active contents'
      and qual ~ 'story_post_in_public_window\(archive_opted_in, market_date, created_at, now\(\)\)'
      and qual not like '%expires_at%'
  ) then
    raise exception 'vendor_contents の公開 SELECT は近況の公開期間を使い、マップの掲載期限とは分離してください';
  end if;

  -- reports / inquiries / product_search_logs（20261013100000）は anon / authenticated から直接 INSERT できない
  select string_agg(format('%s.%s', r.role_name, t.tablename), ', ')
    into bad
  from (values ('anon'), ('authenticated')) as r(role_name)
  cross join (values ('reports'), ('inquiries'), ('product_search_logs')) as t(tablename)
  where has_table_privilege(r.role_name, format('public.%I', t.tablename), 'INSERT');
  if bad is not null then
    raise exception 'reports / inquiries / product_search_logs に直接 INSERT できる権限が残っています: %', bad;
  end if;

  select string_agg(format('%s "%s"', tablename, policyname), ', ')
    into bad
  from pg_policies
  where schemaname = 'public'
    and tablename in ('reports', 'inquiries', 'product_search_logs')
    and cmd in ('INSERT', 'ALL')
    and (roles && array['public', 'anon', 'authenticated']::name[]);
  if bad is not null then
    raise exception 'reports / inquiries / product_search_logs に誰でも INSERT できるポリシーが残っています: %', bad;
  end if;

  -- product_search_logs（20261113100000）は anon / authenticated から直接 SELECT できない
  -- （列単位の GRANT（例: grant select (keyword)）も拾うため has_any_column_privilege を使う）
  if has_any_column_privilege('anon', 'public.product_search_logs', 'select')
     or has_any_column_privilege('authenticated', 'public.product_search_logs', 'select') then
    raise exception 'product_search_logs を anon / authenticated が SELECT できる権限が残っています';
  end if;

  select string_agg(format('"%s"', policyname), ', ')
    into bad
  from pg_policies
  where schemaname = 'public'
    and tablename = 'product_search_logs'
    and cmd in ('SELECT', 'ALL')
    and (roles && array['public', 'anon', 'authenticated']::name[]);
  if bad is not null then
    raise exception 'product_search_logs に anon / authenticated が読める SELECT ポリシーが残っています: %', bad;
  end if;

  -- track_home_visit は anon / authenticated から実行できない
  if has_function_privilege('anon', 'public.track_home_visit(date, text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.track_home_visit(date, text)', 'EXECUTE') then
    raise exception 'track_home_visit が anon / authenticated から実行できる状態です';
  end if;
end;
$$;

-- location_assignments（区画の割り当て）は運営だけが書く。出店者を含め anon / authenticated からは
-- INSERT / UPDATE / DELETE できない（20261008100000）
do $$
declare
  bad text;
begin
  select string_agg(format('%s:%s', r.role_name, p.priv), ', ')
    into bad
  from (values ('anon'), ('authenticated')) as r(role_name)
  cross join (values ('INSERT'), ('UPDATE'), ('DELETE')) as p(priv)
  where has_table_privilege(r.role_name, 'public.location_assignments', p.priv);
  if bad is not null then
    raise exception 'location_assignments に直接書き込める権限が残っています: %', bad;
  end if;

  select string_agg(format('"%s" (%s)', policyname, cmd), ', ')
    into bad
  from pg_policies
  where schemaname = 'public'
    and tablename = 'location_assignments'
    and cmd <> 'SELECT';
  if bad is not null then
    raise exception 'location_assignments に SELECT 以外のポリシーが残っています: %', bad;
  end if;
end;
$$;
