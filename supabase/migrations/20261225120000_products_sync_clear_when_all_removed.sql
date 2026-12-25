-- 主な商品を全部外した保存を、products の一覧（sort_order）にも反映する。
--
-- 20261208170000 で「配列（vendors.main_products）が空なら sort_order に触らない」にしたので、
-- 名前のあった配列を空にした保存でも sort_order が残っていた。説明や旬を持つ商品・看板商品の行は消さずに残すため、
-- 全部外したはずの商品が、地図や編集画面の一覧に出続ける。
--
-- 直すこと: 配列に名前があった店舗が空になったとき（外した操作）だけ、sort_order を消す。
-- もともと配列が空の店舗（移行で products にだけ並び順を振った店舗）の並び順には、今までどおり触らない。
-- 関数の置き換えだけで、既存のデータは変えない。
--
-- 確かめ方: supabase/tests/products_sync_from_vendor.sql（Migrations Check で流す）。

create or replace function public.sync_products_from_vendor_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 値段の null と {}、配列の null と {}、看板の null と空白は同じとみなす。
  -- 編集画面は保存のたびに値段を `?? {}` で送るので、店名だけ直した保存で同期を走らせない
  if tg_op = 'UPDATE'
     and coalesce(new.main_products, '{}') = coalesce(old.main_products, '{}')
     and coalesce(new.main_product_prices, '{}'::jsonb) = coalesce(old.main_product_prices, '{}'::jsonb)
     and nullif(btrim(new.signature_product_name), '') is not distinct from nullif(btrim(old.signature_product_name), '') then
    return null;
  end if;
  perform public.sync_products_from_vendor(new.id);

  -- 名前のあった配列が空になった = 全部外した。残る行を一覧に出さない行にする
  if tg_op = 'UPDATE'
     and exists (select 1 from unnest(old.main_products) as n(name) where btrim(n.name) <> '')
     and not exists (select 1 from unnest(new.main_products) as n(name) where btrim(n.name) <> '') then
    update public.products p
       set sort_order = null
     where p.vendor_id = new.id
       and p.sort_order is not null;
  end if;
  return null;
end;
$$;

revoke execute on function public.sync_products_from_vendor_trigger() from public, anon, authenticated;
