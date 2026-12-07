-- locale_daily（言語の使われ方の日次件数、#1069 PR-4）の権限と集計を確かめる。
--   - anon / authenticated は、表を読めず・直接書けず、関数も実行できない
--   - 同じ日に同じ言語・同じ switched を 2 回数えると count が 2（日付は日本時間）
--   - switched が違えば別の行になる
--   - 言語の値は ja / en に限られ、switched は null にできない
-- 作った行はすべて rollback で消える。
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/locale_daily.sql

begin;

delete from public.locale_daily;

-- anon / authenticated: 表・関数のどちらにも触れない
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    begin
      perform 1 from public.locale_daily;
      raise exception '% could select locale_daily', r;
    exception when insufficient_privilege then null; end;
    begin
      insert into public.locale_daily (day, locale, switched) values (current_date, 'ja', false);
      raise exception '% could insert into locale_daily', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.increment_locale_daily('ja', false);
      raise exception '% could execute increment_locale_daily', r;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;

-- service_role: 数える
set local role service_role;

select public.increment_locale_daily('en', false);
select public.increment_locale_daily('en', false);
select public.increment_locale_daily('en', true);
select public.increment_locale_daily('ja', false);

do $$
declare
  jst_today date := (now() at time zone 'Asia/Tokyo')::date;
  n integer;
begin
  select count into n from public.locale_daily where locale = 'en' and not switched;
  if n is distinct from 2 then
    raise exception 'same locale and switched twice should count 2, got %', n;
  end if;

  select count into n from public.locale_daily where locale = 'en' and switched;
  if n is distinct from 1 then
    raise exception 'switched should be its own row with count 1, got %', n;
  end if;

  if exists (select 1 from public.locale_daily where day <> jst_today) then
    raise exception 'rows should be on the JST date';
  end if;

  if (select count(*) from public.locale_daily) <> 3 then
    raise exception 'expected one row per locale and switched';
  end if;

  -- ja / en 以外の言語は表の制約で断られる
  begin
    perform public.increment_locale_daily('fr', false);
    raise exception 'unknown locale was accepted';
  exception when check_violation then null; end;

  -- switched は必ず true / false
  begin
    perform public.increment_locale_daily('ja', null);
    raise exception 'null switched was accepted';
  exception when not_null_violation then null; end;
end $$;

reset role;

rollback;
