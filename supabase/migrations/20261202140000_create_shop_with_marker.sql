-- 現場登録の「店の作成＋出店位置の紐づけ」を1回の取引にする。
-- 店（vendors）と、紐づけ（field_shop_locations.marker_id）を、同じ取引で作る。
-- どちらかが失敗したら全部戻る（店だけ残る、ということが起きない）。
-- 店番（public_shop_id）は DB の identity が自動で振る（変更不可）。座標は店が持たない。
-- 呼び出しは service_role（管理画面の API）だけ。

create or replace function public.create_shop_with_marker(
  p_shop_name text,
  p_category_id uuid,
  p_marker_id uuid,
  p_user_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_vendor_id uuid := gen_random_uuid();
begin
  if p_marker_id is not null and not exists (
    select 1 from public.market_locations where id = p_marker_id
  ) then
    raise exception 'marker_not_found' using errcode = 'P0002';
  end if;

  insert into public.vendors (id, shop_name, category_id, listing_status)
  values (v_vendor_id, p_shop_name, p_category_id, 'pending');

  if p_marker_id is not null then
    insert into public.field_shop_locations (vendor_id, marker_id, latitude, longitude, source, accuracy_m, updated_by, updated_at)
    values (v_vendor_id, p_marker_id, null, null, null, null, p_user_id, now());
  end if;

  return v_vendor_id;
end;
$$;

revoke all on function public.create_shop_with_marker(text, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_shop_with_marker(text, uuid, uuid, uuid) to service_role;

comment on function public.create_shop_with_marker(text, uuid, uuid, uuid) is
  '現場登録: 店の作成と出店位置の紐づけを1回の取引で行う（service_role のみ）';
