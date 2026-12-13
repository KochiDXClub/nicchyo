-- 1店舗×1言語で1行。店舗だけ・言語だけが同じ訳は共存できる。
begin;
do $$
declare
  shop_a uuid;
  shop_b uuid;
  original public.shop_translations%rowtype;
  saved public.shop_translations%rowtype;
begin
  insert into public.vendors(shop_name) values ('翻訳テスト店A') returning id into shop_a;
  insert into public.vendors(shop_name) values ('翻訳テスト店B') returning id into shop_b;
  insert into public.shop_translations(vendor_id, locale, name, source_hash)
    values (shop_a, 'en', 'Shop A', 'original') returning * into original;
  insert into public.shop_translations(vendor_id, locale, name, source_hash)
    values (shop_a, 'fr', 'Magasin A', 'autre'), (shop_b, 'en', 'Shop B', 'second');

  begin
    insert into public.shop_translations(vendor_id, locale, name, source_hash)
      values (shop_a, 'en', 'Duplicate', 'duplicate');
    raise exception '同じ店舗・言語の翻訳が二重登録されました';
  exception when unique_violation then
    null; -- PostgreSQLが重複を拒否した場合だけ続ける。
  end;

  select * into strict saved from public.shop_translations where vendor_id = shop_a and locale = 'en';
  if saved is distinct from original then
    raise exception '重複を拒否した後に既存の翻訳行が変化しました';
  end if;
end $$;
rollback;
