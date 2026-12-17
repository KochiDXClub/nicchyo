-- In CI this suite runs after all migrations on a local-only database.
begin;

do $$
declare
  m uuid;
  shop uuid;
  other_shop uuid;
  other_account uuid := gen_random_uuid();
  viewer_account uuid := gen_random_uuid();
  account uuid := gen_random_uuid();
  archive_id uuid := gen_random_uuid();
  recent_legacy_id uuid := gen_random_uuid();
  legacy_id uuid := gen_random_uuid();
  orphan_id uuid := gen_random_uuid();
  today_jst date := (now() at time zone 'Asia/Tokyo')::date;
  found_count bigint;
  changed_count bigint;
begin
  if not public.story_post_in_public_window(true, date '2026-12-13', now(), timestamptz '2027-12-12 14:59:59+00')
    or public.story_post_in_public_window(true, date '2026-12-13', now(), timestamptz '2027-12-12 15:00:00+00')
    or not public.story_post_in_public_window(true, date '2028-02-29', now(), timestamptz '2029-02-27 14:59:59+00')
    or public.story_post_in_public_window(true, date '2028-02-29', now(), timestamptz '2029-02-27 15:00:00+00')
  then raise exception 'JST の周年境界（うるう日を含む）が不一致'; end if;

  if not public.story_post_in_public_window(false, today_jst, now() - interval '31 days' + interval '1 second', now())
    or public.story_post_in_public_window(false, today_jst, now() - interval '31 days', now())
  then raise exception '既存投稿の31日境界が不一致'; end if;

  if not exists (
    select 1 from storage.buckets
    where id = 'story-archive-images' and not public and file_size_limit = 2097152
      and allowed_mime_types @> array['image/webp', 'image/jpeg', 'image/png']
  ) then raise exception 'アーカイブ画像の非公開バケット設定が不一致'; end if;

  insert into public.markets (slug, name, weekday, is_public)
    values ('story-archive-test-' || left(archive_id::text, 8), 'アーカイブ検証市',
      extract(dow from today_jst)::int, true)
    returning id into m;
  insert into public.vendors (shop_name, listing_status)
    values ('アーカイブ検証店', 'allowed') returning id into shop;
  insert into public.vendors (shop_name, listing_status)
    values ('別の検証店', 'allowed') returning id into other_shop;
  insert into auth.users (id) values (account), (other_account), (viewer_account);
  insert into public.shop_members (vendor_id, user_id, permissions) values
    (shop, account, array['post']), (other_shop, other_account, array['post']),
    (shop, viewer_account, array['analytics']);

  insert into public.vendor_contents (id, vendor_id, title, image_url, expires_at, created_at, market_id, market_date)
    values (legacy_id, shop, '既存の公開期間', '/test.jpg', now() - interval '2 days',
      now() - interval '40 days', m, today_jst),
      (recent_legacy_id, shop, '掲載期限後も見える既存投稿', '/test.jpg', now() - interval '2 days',
      now() - interval '3 days', m, today_jst);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', account)::text, true);
  set local role authenticated;

  -- The archive copy can be uploaded before the post is inserted.
  insert into storage.objects (bucket_id, name)
    values ('story-archive-images', shop::text || '/' || archive_id::text),
      ('story-archive-images', shop::text || '/' || orphan_id::text);

  begin
    insert into public.vendor_contents
      (vendor_id, title, image_url, expires_at, archive_opted_in, market_id, market_date)
      values (shop, '不正な画像参照', '/test.jpg', now() + interval '1 day', true, m, today_jst);
    raise exception 'アーカイブ画像の不正な参照を保存できた';
  exception when check_violation then null;
  end;
  begin
    update public.vendor_contents
      set archive_opted_in = true, image_url = '/api/stories/media/' || legacy_id::text where id = legacy_id;
    raise exception '既存投稿を後から公開アーカイブにできた';
  exception when check_violation then null;
  end;
  insert into public.vendor_contents
    (id, vendor_id, title, image_url, expires_at, created_at, archive_opted_in, market_id, market_date)
    values (archive_id, shop, '公開アーカイブ', '/api/stories/media/' || archive_id::text,
      now() - interval '2 days', now() - interval '40 days', true, m, today_jst);
  begin
    update public.vendor_contents set image_url = '/test.jpg' where id = archive_id;
    raise exception 'アーカイブの画像参照を書き換えられた';
  exception when check_violation then null;
  end;

  if exists (select 1 from storage.objects where bucket_id = 'story-archive-images') then
    raise exception '投稿メンバーが非公開バケットを通常 SELECT できた';
  end if;
  reset role;

  -- Authenticated inserts have their created_at normalized to now(); age this
  -- fixture as the test administrator to verify the RLS beyond day 31.
  update public.vendor_contents set created_at = now() - interval '40 days' where id = archive_id;
  select post_count into found_count from public.count_story_occurrence_posts(today_jst, today_jst)
    where market_id = m and market_date = today_jst;
  if found_count is distinct from 2 then raise exception '公開の2件のはずが % 件', found_count; end if;

  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;
  if exists (select 1 from public.vendor_contents where id = legacy_id)
    or not exists (select 1 from public.vendor_contents where id = recent_legacy_id)
    or not exists (select 1 from public.vendor_contents where id = archive_id)
    or exists (select 1 from storage.objects where bucket_id = 'story-archive-images')
  then raise exception '匿名の31日公開・アーカイブ・画像アクセス条件が不一致'; end if;
  reset role;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', other_account)::text, true);
  set local role authenticated;
  update public.vendor_contents set status = 'hidden' where id = archive_id;
  get diagnostics changed_count = row_count;
  if changed_count <> 0 then raise exception '別店舗の投稿を取り下げられた'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', viewer_account)::text, true);
  update public.vendor_contents set status = 'hidden' where id = archive_id;
  get diagnostics changed_count = row_count;
  if changed_count <> 0 then raise exception '投稿権限のない所属メンバーが取り下げられた'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', account)::text, true);
  begin
    update public.vendor_contents set status = 'hidden', created_at = now() where id = archive_id;
    raise exception '取り下げと同時に投稿日時を書き換えられた';
  exception when insufficient_privilege then null;
  end;
  update public.vendor_contents set status = 'hidden' where id = archive_id;
  get diagnostics changed_count = row_count;
  if changed_count <> 1 or not exists (
    select 1 from public.vendor_contents where id = archive_id and status = 'hidden'
  ) then raise exception '投稿メンバーが取り下げられないか、履歴が消えた'; end if;
  begin
    update public.vendor_contents set status = 'active' where id = archive_id;
    raise exception '出店者が非公開にした投稿を再公開できた';
  exception when insufficient_privilege then null;
  end;
  reset role;
  select post_count into found_count from public.count_story_occurrence_posts(today_jst, today_jst)
    where market_id = m and market_date = today_jst;
  if found_count is distinct from 1 then raise exception '取り下げ後の公開件数が不一致: % 件', found_count; end if;

  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;
  if exists (select 1 from public.vendor_contents where id = archive_id)
  then raise exception '非表示投稿が公開アーカイブに見えた'; end if;
  reset role;
end $$;

rollback;
