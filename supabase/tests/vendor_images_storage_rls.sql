-- vendor-images の SELECT（一覧・上書き・削除の前提）が、店舗メンバーの権限どおりに絞られていることを確かめる。
-- 監査 SEC-DB-05: ログインしていない人や別の店が、店舗フォルダのファイル名を一覧できないこと。
-- 写真の表示は公開 URL（RLS を通らない）なので、ここでは扱わない。
begin;

do $$
declare
  shop uuid;
  other_shop uuid;
  owner_id uuid := gen_random_uuid();
  poster_id uuid := gen_random_uuid();
  editor_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  scenario record;
  visible text[];
begin
  insert into auth.users (id) values (owner_id), (poster_id), (editor_id), (other_id);
  insert into public.vendors (shop_name) values ('写真一覧テスト店') returning id into shop;
  insert into public.vendors (shop_name) values ('写真一覧テスト別店') returning id into other_shop;
  insert into public.shop_members (vendor_id, user_id, role, permissions) values
    (shop, owner_id, 'owner', '{}'),
    (shop, poster_id, 'member', array['post']),
    (shop, editor_id, 'member', array['store_edit']),
    (other_shop, other_id, 'owner', '{}');

  insert into storage.objects (bucket_id, name) values
    ('vendor-images', shop || '/store-main.webp'),
    ('vendor-images', shop || '/product-1.webp'),
    ('vendor-images', shop || '/1700000000000.webp'),
    -- 旧フォルダの問い合わせ添付は、代表者にも見せない（restrictive の no public inquiry image listing）
    ('vendor-images', shop || '/inquiries/old.webp');

  for scenario in
    select * from (values
      ('ログインしていない人', 'anon', null::uuid, array[]::text[]),
      ('別の店の代表者', 'authenticated', other_id, array[]::text[]),
      ('投稿だけのメンバー', 'authenticated', poster_id, array['1700000000000.webp']),
      ('店舗情報の編集だけのメンバー', 'authenticated', editor_id, array['product-1.webp', 'store-main.webp']),
      ('代表者', 'authenticated', owner_id, array['1700000000000.webp', 'product-1.webp', 'store-main.webp'])
    ) as s(label, db_role, user_id, expected)
  loop
    perform set_config('request.jwt.claims',
      coalesce(jsonb_build_object('sub', scenario.user_id, 'role', scenario.db_role)::text, '{}'), true);
    execute format('set local role %I', scenario.db_role);
    select coalesce(array_agg(split_part(name, '/', 2) order by name), array[]::text[]) into visible
      from storage.objects where bucket_id = 'vendor-images' and name like shop || '/%';
    reset role;
    if visible is distinct from scenario.expected then
      raise exception '% に見える vendor-images のファイルが違う: % (期待: %)', scenario.label, visible, scenario.expected;
    end if;
  end loop;
end $$;

rollback;
