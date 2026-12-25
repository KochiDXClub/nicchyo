-- 新しい非公開バケットの境界を、実際のanon/authenticatedロールで検証する。
-- すべてテスト用の行。成功時も失敗時もセッションを閉じれば実データに残さない。
begin;
-- Storage APIと同じトランザクション設定でDELETEのRLSを検証する。
-- Storageの直接SQL削除ガードによる拒否を、RLSの成功と誤認しない。
-- この設定はrollbackで破棄され、権限・ポリシー自体は変更しない。
set local storage.allow_delete_query = 'true';
insert into auth.users (id, email) values
 ('ee000001-0000-4000-8000-000000000001', 'security-owner@example.invalid'),
 ('ee000001-0000-4000-8000-000000000002', 'security-outsider@example.invalid'),
 ('ee000001-0000-4000-8000-000000000003', 'security-member@example.invalid'),
 ('ee000001-0000-4000-8000-000000000004', 'security-shop-b@example.invalid');
insert into public.vendors (id, shop_name) values
 ('ee000002-0000-4000-8000-000000000001', 'Security regression fixture'),
 ('ee000002-0000-4000-8000-000000000002', 'Security shop B');
insert into public.shop_members (vendor_id, user_id, role, permissions) values
 ('ee000002-0000-4000-8000-000000000001', 'ee000001-0000-4000-8000-000000000001', 'owner', '{}'),
 ('ee000002-0000-4000-8000-000000000001', 'ee000001-0000-4000-8000-000000000003', 'member', '{}'),
 ('ee000002-0000-4000-8000-000000000002', 'ee000001-0000-4000-8000-000000000004', 'member', '{inquiries}');
insert into storage.objects (bucket_id, name) values
 ('vendor-inquiry-images', 'ee000002-0000-4000-8000-000000000001/inquiries/secret.webp'),
 ('vendor-images', 'ee000002-0000-4000-8000-000000000001/inquiries/legacy.webp'),
 ('vendor-images', 'ee000002-0000-4000-8000-000000000001/store-main.webp');
do $$ begin
  if (select public from storage.buckets where id = 'vendor-inquiry-images') is distinct from false then
    raise exception 'Inquiry bucket must be private';
  end if;
  -- 店舗写真の表示は公開バケットの公開 URL（/storage/v1/object/public/…）で行い、RLS を通らない。
  -- 一覧（storage.objects の SELECT）を閉じても表示できるのは、このバケットが公開だから。
  if (select public from storage.buckets where id = 'vendor-images') is distinct from true then
    raise exception 'Shop photo bucket must stay public so photos display by public URL';
  end if;
end $$;

set local role anon;
do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'vendor-inquiry-images') then
    raise exception 'anon can read private attachments';
  end if;
  if exists (select 1 from storage.objects where name = 'ee000002-0000-4000-8000-000000000001/inquiries/legacy.webp') then
    raise exception 'anon can enumerate legacy attachments';
  end if;
  -- 匿名でのファイル一覧は閉じている（20261217100000）。表示は上の公開バケットの確認で担保する
  if exists (select 1 from storage.objects where name = 'ee000002-0000-4000-8000-000000000001/store-main.webp') then
    raise exception 'anon can enumerate shop photos';
  end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ee000001-0000-4000-8000-000000000001","app_metadata":{"role":"vendor"}}', true);
do $$ declare affected integer; begin
  if not exists (select 1 from storage.objects where bucket_id = 'vendor-inquiry-images') then
    raise exception 'Owner cannot read own attachment';
  end if;
  insert into storage.objects (bucket_id, name)
  values ('vendor-inquiry-images', 'ee000002-0000-4000-8000-000000000001/inquiries/new.webp');
  begin
    insert into storage.objects (bucket_id, name)
    values ('vendor-images', 'ee000002-0000-4000-8000-000000000001/inquiries/blocked.webp');
    raise exception 'Owner uploaded attachment to public bucket';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name)
    values ('vendor-inquiry-images', 'ee000002-0000-4000-8000-000000000001/inquiries/nested/file.webp');
    raise exception 'Nested attachment path accepted';
  exception when insufficient_privilege then null; end;
  delete from storage.objects where bucket_id = 'vendor-inquiry-images'
    and name = 'ee000002-0000-4000-8000-000000000001/inquiries/new.webp';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Owner cannot delete own attachment'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"ee000001-0000-4000-8000-000000000002","user_metadata":{"role":"admin"}}', true);
do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'vendor-inquiry-images') then
    raise exception 'Outsider or forged user_metadata can read private attachment';
  end if;
  begin
    insert into storage.objects (bucket_id, name)
    values ('vendor-inquiry-images', 'ee000002-0000-4000-8000-000000000001/inquiries/foreign.webp');
    raise exception 'Outsider can upload to another shop';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"ee000001-0000-4000-8000-000000000004","app_metadata":{"role":"vendor"}}', true);
do $$ declare affected integer; begin
  if exists (select 1 from storage.objects where bucket_id = 'vendor-inquiry-images') then
    raise exception 'Shop B can read shop A attachments';
  end if;
  begin
    insert into storage.objects (bucket_id, name)
    values ('vendor-inquiry-images', 'ee000002-0000-4000-8000-000000000001/inquiries/shop-b.webp');
    raise exception 'Shop B can upload to shop A';
  exception when insufficient_privilege then null; end;
  insert into storage.objects (bucket_id, name)
  values ('vendor-inquiry-images', 'ee000002-0000-4000-8000-000000000002/inquiries/own.webp');
  if not exists (select 1 from storage.objects where name = 'ee000002-0000-4000-8000-000000000002/inquiries/own.webp') then
    raise exception 'Authorized shop B member cannot read own attachment';
  end if;
  delete from storage.objects where bucket_id = 'vendor-inquiry-images'
    and name = 'ee000002-0000-4000-8000-000000000001/inquiries/secret.webp';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Shop B can delete shop A attachments'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"ee000001-0000-4000-8000-000000000003","app_metadata":{"role":"vendor"}}', true);
do $$ declare affected integer; begin
  delete from storage.objects where bucket_id = 'vendor-inquiry-images';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Unprivileged member can delete attachments'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'vendor-inquiry-images') then
    raise exception 'Member without inquiries permission can read attachment';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"ee000001-0000-4000-8000-000000000002","app_metadata":{"role":"moderator"}}', true);
do $$ begin
  if not exists (select 1 from storage.objects where bucket_id = 'vendor-inquiry-images') then
    raise exception 'Authorized operator cannot read attachment';
  end if;
end $$;
reset role;
rollback;
