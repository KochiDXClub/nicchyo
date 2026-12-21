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
    or not has_table_privilege('service_role', 'public.vendor_market_attendance', 'update')
    or has_table_privilege('service_role', 'public.vendor_market_attendance', 'delete')
  then raise exception 'attendance privileges differ from intended scope'; end if;

  -- JST 土曜0時（前日）の回答は許可。翌日に逆の回答で更新しても一行だけ。
  insert into public.vendor_market_attendance (vendor_id,market_id,market_date,confirmed_at,will_attend)
    values (v,m,'2026-12-27','2026-12-25 15:00+00',true);
  insert into public.vendor_market_attendance (vendor_id,market_id,market_date,confirmed_at,will_attend)
    values (v,m,'2026-12-27','2026-12-27 14:59+00',false)
    on conflict (vendor_id, market_id, market_date) do update
      set will_attend = excluded.will_attend, confirmed_at = excluded.confirmed_at;
  if (select count(*) from public.vendor_market_attendance where vendor_id = v) <> 1
    or (select will_attend from public.vendor_market_attendance where vendor_id = v) is distinct from false
    then raise exception 'attendance response did not change in place'; end if;

  begin
    update public.vendor_market_attendance set confirmed_at = '2026-12-25 14:59:59+00'
      where vendor_id = v and market_id = m and market_date = '2026-12-27';
    raise exception 'confirmation accepted two days early';
  exception when check_violation then null;
  end;
  begin
    update public.vendor_market_attendance set confirmed_at = '2026-12-27 15:00+00'
      where vendor_id = v and market_id = m and market_date = '2026-12-27';
    raise exception 'confirmation accepted on the next day';
  exception when check_violation then null;
  end;
end $$;
rollback;
