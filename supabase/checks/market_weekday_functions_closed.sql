-- 市の曜日を引く SECURITY DEFINER 関数を、anon / authenticated が呼べないことを確かめる（20261210100000）。
--   - market_weekday_for_location / market_day_matches_location: anon・authenticated に EXECUTE が無い。service_role にはある
--   - notify_kotodute_reported: 残っていない
--
-- 使い方（CI の Migrations Check で実行している）:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/market_weekday_functions_closed.sql

do $$
declare
  fn text;
  r text;
begin
  foreach fn in array array[
    'public.market_weekday_for_location(uuid)',
    'public.market_day_matches_location(uuid, date)'
  ] loop
    foreach r in array array['anon', 'authenticated'] loop
      if has_function_privilege(r, fn, 'EXECUTE') then
        raise exception '% が % を呼べる（EXECUTE が残っている）', r, fn;
      end if;
    end loop;
    if not has_function_privilege('service_role', fn, 'EXECUTE') then
      raise exception 'service_role が % を呼べない', fn;
    end if;
  end loop;

  if to_regprocedure('public.notify_kotodute_reported()') is not null then
    raise exception 'notify_kotodute_reported() が残っている';
  end if;

  raise notice 'market_weekday_functions_closed: OK';
end $$;
