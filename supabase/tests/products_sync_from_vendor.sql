-- 商品の移行期間の橋渡し（vendors の配列 → products）の動きを確かめる。
-- マイグレーション 20261208140000（トリガー sync_products_from_vendor）と 20261208170000（配列が空の店舗の修正）、
-- 20261225120000（全部外したときの修正）。
--
-- 特に、配列（main_products）が空の店舗で並び順（sort_order）を消さないこと。
-- 消すと、店名だけ直した保存などで地図・AI 案内から商品が消える（#1362 のレビュー）。
--
-- CI のマイグレーション適用済み隔離 DB で実行。変更はすべてロールバックする。
begin;
do $$
declare
  v uuid := 'f4000000-0000-4000-8000-000000000001';
  pa uuid := 'f5000000-0000-4000-8000-00000000000a';
  pb uuid := 'f5000000-0000-4000-8000-00000000000b';
  stamp timestamptz;
begin
  -- 配列が空で、products に並び順の振られた行がある店舗（移行後の状態）
  insert into public.vendors(id, shop_name) values (v, '同期テストの店');
  update public.vendors set main_product_prices = null where id = v;
  insert into public.products(id, vendor_id, name, sort_order, updated_at)
    values (pa, v, 'りんご', 1, now() - interval '1 day'),
           (pb, v, 'みかん', 2, now() - interval '1 day');
  select max(updated_at) into stamp from public.products where vendor_id = v;

  -- 1. 店名だけ直す保存（値段は null → {} で送られてくる）では、products に何も書かない
  update public.vendors set shop_name = '同期テストの店（改）', main_product_prices = '{}'::jsonb where id = v;
  if (select max(updated_at) from public.products where vendor_id = v) <> stamp then
    raise exception '店名だけの保存で products が書き換わった';
  end if;

  -- 2. 配列が空のまま値段が変わっても、並び順は消えない。値段は同じ名前の行に写る
  update public.vendors set main_product_prices = '{"りんご": 120}'::jsonb where id = v;
  if (select sort_order from public.products where id = pa) is distinct from 1
     or (select sort_order from public.products where id = pb) is distinct from 2 then
    raise exception '配列が空の店舗で並び順が消えた';
  end if;
  if (select price from public.products where id = pa) is distinct from 120 then
    raise exception '配列が空の店舗で値段が写らない';
  end if;

  -- 3. 配列が空のまま看板を付けても、並び順は消えない
  update public.vendors set signature_product_name = ' みかん ' where id = v;
  if not (select is_signature from public.products where id = pb)
     or (select is_signature from public.products where id = pa)
     or (select sort_order from public.products where id = pa) is distinct from 1 then
    raise exception '配列が空の店舗で看板の印か並び順がおかしい';
  end if;

  -- 4. 配列に名前が入ったら、配列に合わせる（無い名前は行を作り、外れた行は一覧に出さない）
  update public.vendors
     set main_products = array['みかん', 'ぶどう'], main_product_prices = '{"ぶどう": 500}'::jsonb
   where id = v;
  if (select sort_order from public.products where id = pb) is distinct from 1
     or (select sort_order from public.products where id = pa) is not null
     or (select sort_order from public.products where vendor_id = v and name = 'ぶどう') is distinct from 2
     or (select price from public.products where vendor_id = v and name = 'ぶどう') is distinct from 500 then
    raise exception '配列に合わせた同期がおかしい';
  end if;

  -- 5. 看板の付け替え。店舗ごとに1件まで
  update public.vendors set signature_product_name = 'ぶどう' where id = v;
  if (select count(*) from public.products where vendor_id = v and is_signature) <> 1
     or not (select is_signature from public.products where vendor_id = v and name = 'ぶどう') then
    raise exception '看板の付け替えがおかしい';
  end if;

  -- 6. 名前のあった配列を空にしたら（全部外したら）、残った行も一覧に出さない。看板の印は残る
  update public.vendors set main_products = '{}', main_product_prices = '{}'::jsonb where id = v;
  if exists (select 1 from public.products where vendor_id = v and sort_order is not null) then
    raise exception '全部外したのに一覧に商品が残る';
  end if;
  if not (select is_signature from public.products where vendor_id = v and name = 'ぶどう') then
    raise exception '全部外したら看板の印まで消えた';
  end if;

  -- 同期の関数は RPC として呼べない
  if has_function_privilege('authenticated', 'public.sync_products_from_vendor(uuid)', 'execute')
     or has_function_privilege('anon', 'public.backfill_products_from_vendors()', 'execute') then
    raise exception '同期の関数がクライアントから呼べる';
  end if;
end $$;
rollback;
