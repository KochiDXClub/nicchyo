-- 全移行後の隔離DBで開催回・公開件数・既存投稿と店舗権限を確認する。
begin;

do $$
declare
  sun uuid;
  thu uuid;
  hidden_market uuid;
  available_shop uuid;
  other_shop uuid;
  pending_shop uuid;
  poster uuid := gen_random_uuid();
  content_id uuid;
  count_before integer;
  actual integer;
  today date := (now() at time zone 'Asia/Tokyo')::date;
  sunday date := today + ((7 - extract(dow from today)::int) % 7);
  thursday date := today + ((11 - extract(dow from today)::int) % 7);
begin
  insert into public.markets (slug, name, weekday, is_public) values ('story-sunday-fixture', '日曜テスト市', 0, true) returning id into sun;
  insert into public.markets (slug, name, weekday, is_public) values ('story-thursday-fixture', '木曜テスト市', 4, true) returning id into thu;
  insert into public.markets (slug, name, weekday, is_public) values ('story-private-fixture', '非公開テスト市', 4, true) returning id into hidden_market;
  insert into public.market_days (market_id, market_date, status) values
    (thu, thursday + 7, 'closed'), (thu, thursday + 1, 'special');

  if not exists (select 1 from public.story_market_occurrences(sunday - 62, sunday) where market_id = sun and market_date = sunday)
    or exists (select 1 from public.story_market_occurrences(sunday - 63, sunday))
  then raise exception '開催回 RPC の期間上限が不一致'; end if;

  if not exists (select 1 from public.story_market_occurrences(sunday - 7, sunday) where market_id = sun and market_date = sunday - 7 and status = 'open')
    or not exists (select 1 from public.story_market_occurrences(thursday, thursday + 7) where market_id = thu and market_date = thursday + 7 and status = 'closed')
    or not exists (select 1 from public.story_market_occurrences(thursday, thursday + 7) where market_id = thu and market_date = thursday + 1 and status = 'special')
  then raise exception '過去の通常開催、休市、特別開催の解決が不一致'; end if;

  insert into auth.users (id) values (poster);
  insert into public.vendors (shop_name, listing_status) values ('近況テスト店', 'allowed') returning id into available_shop;
  insert into public.vendors (shop_name, listing_status) values ('別のテスト店', 'allowed') returning id into other_shop;
  insert into public.vendors (shop_name, listing_status) values ('公開前テスト店', 'pending') returning id into pending_shop;
  insert into public.shop_members (vendor_id, user_id, permissions) values (available_shop, poster, array['post']);

  insert into public.vendor_contents (vendor_id, title, image_url, expires_at, market_id, market_date)
  values (other_shop, '自店舗以外の投稿', '/test.jpg', now() + interval '1 day', sun, sunday) returning id into content_id;
  -- 旧クライアントのように開催回を送らない保存も許容する。
  insert into public.vendor_contents (vendor_id, title, image_url, expires_at)
  values (available_shop, '指定なし', '/test.jpg', now() + interval '1 day');

  perform set_config('request.jwt.claims', jsonb_build_object('sub', poster)::text, true);
  set local role authenticated;
  -- 投稿は期限を過ぎても既存の31日公開範囲。地図用の expires_at は触らない。
  insert into public.vendor_contents (vendor_id, title, image_url, expires_at, market_id, market_date)
  select available_shop, '木曜の投稿 ' || i, '/test.jpg', now() - interval '1 day', thu, thursday
  from generate_series(1, 20) i;
  update public.vendor_contents set market_id = thu, market_date = thursday where id = content_id;
  get diagnostics actual = row_count;
  if actual <> 0 then raise exception '別の店の開催回を編集できた'; end if;
  for count_before in 1..4 loop
    begin
      insert into public.vendor_contents (vendor_id, title, expires_at, market_id, market_date)
      values (available_shop, '拒否対象', now() + interval '1 day', thu,
        case count_before when 1 then thursday + 7 when 2 then thursday + 2 when 3 then null else thursday + 28 end);
      raise exception '休市・非開催・片方のみ・期間外の指定が保存された';
    exception when check_violation then null;
    end;
  end loop;
  reset role;

  insert into public.vendor_contents (vendor_id, title, image_url, expires_at, market_id, market_date, status)
  values (available_shop, '非表示', '/test.jpg', now() + interval '1 day', thu, thursday, 'hidden'),
    (pending_shop, '公開前', '/test.jpg', now() + interval '1 day', thu, thursday, 'active'),
    (available_shop, '市の公開停止前', '/test.jpg', now() + interval '1 day', hidden_market, thursday, 'active');
  update public.markets set is_public = false where id = hidden_market;

  select post_count into actual from public.count_story_occurrence_posts(today, today + 27)
    where market_id = thu and market_date = thursday;
  if actual is distinct from 20 then raise exception '公開件数: 期待20、実測%', actual; end if;
  if not exists (select 1 from public.count_story_occurrence_posts(thursday - 62, thursday) where market_id = thu and post_count = 20)
    or exists (select 1 from public.count_story_occurrence_posts(thursday - 63, thursday))
  then raise exception '公開件数 RPC の期間上限が不一致'; end if;

  -- 非公開にしても関連する投稿は保存され、物理削除で関連が失われない。
  begin
    delete from public.markets where id = hidden_market;
    raise exception '投稿のある市を物理削除できた';
  exception when foreign_key_violation then null;
  end;
  if not exists (select 1 from public.vendor_contents where market_id = hidden_market and market_date = thursday and status = 'active')
  then raise exception '市の公開停止で元の投稿が保持されなかった'; end if;
  if exists (select 1 from public.count_story_occurrence_posts(today, today + 27) where market_id = hidden_market)
    or exists (select 1 from public.story_market_occurrences(today, today + 27) where market_id = hidden_market)
  then raise exception '非公開の市が集計に出た'; end if;
  if exists (select 1 from public.count_story_occurrence_posts(today, today + 27) where market_id = thu and market_date = thursday + 7)
  then raise exception '0件の開催回に投稿がある'; end if;

  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;
  select count(*) into actual from public.vendor_contents where market_id = thu;
  if actual <> 20 then raise exception '匿名の公開件数: 期待20、実測%', actual; end if;
  if exists (select 1 from public.vendor_contents where market_id = hidden_market) then
    raise exception '非公開の市の投稿が見える';
  end if;
  reset role;

  if not exists (select 1 from public.vendor_contents where id = content_id and market_id = sun and market_date = sunday)
    or not exists (select 1 from public.vendor_contents where vendor_id = available_shop and title = '指定なし' and market_id is null and market_date is null)
  then raise exception '別店舗または未指定行が変わった'; end if;
end $$;

rollback;

-- 同じ公開面を使う1年アーカイブもマイグレーションCIで検証する。
\ir story_public_archive.sql
