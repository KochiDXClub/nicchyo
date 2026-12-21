begin;
insert into public.vendors (id, shop_name)
values ('12345678-4234-4234-a234-123456780001','テスト店舗');

do $$
declare
  v uuid := '12345678-4234-4234-a234-123456780001';
  m uuid := (select id from public.markets where slug = 'nichiyo');
begin
  if m is null then raise exception 'Sunday market missing'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.vendor_market_attendance'::regclass)
    or has_table_privilege('anon', 'public.vendor_market_attendance', 'select,insert,update,delete')
    or has_table_privilege('authenticated', 'public.vendor_market_attendance', 'select,insert,update,delete')
    or not has_table_privilege('service_role', 'public.vendor_market_attendance', 'select')
    or not has_table_privilege('service_role', 'public.vendor_market_attendance', 'insert')
    or not has_table_privilege('service_role', 'public.vendor_market_attendance', 'delete')
    or has_table_privilege('service_role', 'public.vendor_market_attendance', 'update')
  then raise exception 'attendance privileges differ from intended scope'; end if;

  -- JST 土曜 0時（前日）を許可。再送しても一件のみ。
  insert into public.vendor_market_attendance values (v,m,'2026-12-27','2026-12-25 15:00+00');
  insert into public.vendor_market_attendance values (v,m,'2026-12-27','2026-12-27 14:59+00')
  on conflict (vendor_id, market_id, market_date) do nothing;
  if (select count(*) from public.vendor_market_attendance where vendor_id = v) <> 1
    then raise exception 'duplicate confirmation'; end if;

  delete from public.vendor_market_attendance where vendor_id = v and market_id = m and market_date = '2026-12-27';
  if exists (select 1 from public.vendor_market_attendance where vendor_id = v)
    then raise exception 'withdrawal did not remove confirmation'; end if;

  begin
    insert into public.vendor_market_attendance values (v,m,'2026-12-27','2026-12-25 14:59:59+00');
    raise exception 'confirmation accepted two days early';
  exception when check_violation then null;
  end;
  begin
    insert into public.vendor_market_attendance values (v,m,'2026-12-27','2026-12-27 15:00+00');
    raise exception 'confirmation accepted on the next day';
  exception when check_violation then null;
  end;
end $$;
rollback;
