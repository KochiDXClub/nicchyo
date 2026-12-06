-- 丁目の名前を変えたとき、その丁目の出店位置の district も同じ名前にする（PR-5）。
-- 丁目の正本は area_id なので、area_id がその丁目の行を書き換える（名前が違っていても揃う）。
-- area_id がまだ無い行は、今までどおり、同じ市で名前（district）が一致する行を対象にする。
-- area_id が別の丁目を指す行は触らない（名前が同じでも、別の丁目の出店位置を移さないため）。
create or replace function public.rename_market_area(p_id uuid, p_label text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_market_id uuid;
  v_old_label text;
begin
  select market_id, label into v_market_id, v_old_label
  from public.market_areas where id = p_id for update;
  if not found then
    raise exception 'market_area_not_found' using errcode = 'P0002';
  end if;
  if v_old_label = p_label then
    return;
  end if;
  update public.market_areas set label = p_label, updated_at = now() where id = p_id;
  update public.market_locations set district = p_label
  where area_id = p_id
     or (area_id is null and market_id = v_market_id and district = v_old_label);
end;
$$;

revoke execute on function public.rename_market_area(uuid, text) from public, anon, authenticated;
grant execute on function public.rename_market_area(uuid, text) to service_role;
