-- docs/requirements/admin.md「掲載許可」と店舗メンバーの権限を、全移行後の隔離DBで確認する。
-- 列の公開範囲は checks/vendor_listing_consent_columns.sql が別途検査する。
begin;

do $$
declare
  listed uuid;
  pending uuid;
  declined uuid;
  editor uuid := gen_random_uuid();
  poster uuid := gen_random_uuid();
  scenario record;
  visible text[];
  affected integer;
begin
  insert into auth.users (id) values (editor), (poster);
  insert into public.vendors (shop_name, listing_status)
    values ('公開テスト店', 'allowed') returning id into listed;
  -- 新規店舗は掲載許可を得るまで pending。
  insert into public.vendors (shop_name) values ('未許可テスト店') returning id into pending;
  insert into public.vendors (shop_name, listing_status)
    values ('掲載辞退テスト店', 'declined') returning id into declined;
  insert into public.shop_members (vendor_id, user_id, permissions) values
    (pending, editor, array['store_edit']),
    (pending, poster, array['post']);

  -- 各状態に対応する店舗は1件ずつ。件数だけでなく、どの状態の店が見えるかを比較する。
  for scenario in
    select * from (values
      ('来訪者', 'anon', '{}'::jsonb, array['allowed']),
      ('一般利用者', 'authenticated', jsonb_build_object('sub', gen_random_uuid()), array['allowed']),
      ('投稿担当', 'authenticated', jsonb_build_object('sub', poster), array['allowed', 'pending']),
      ('編集担当', 'authenticated', jsonb_build_object('sub', editor), array['allowed', 'pending']),
      ('管理者', 'authenticated', '{"app_metadata":{"role":"admin"}}'::jsonb, array['allowed', 'declined', 'pending']),
      ('モデレーター', 'authenticated', '{"app_metadata":{"role":"moderator"}}'::jsonb, array['allowed', 'declined', 'pending'])
    ) as cases(label, db_role, claims, expected)
  loop
    perform set_config('request.jwt.claims', scenario.claims::text, true);
    perform set_config('role', scenario.db_role, true);
    select array_agg(listing_status order by listing_status) into visible
      from public.vendors where id in (listed, pending, declined);
    if visible is distinct from scenario.expected then
      raise exception '% の店舗閲覧: 期待 %, 実測 %', scenario.label, scenario.expected, visible;
    end if;
    reset role;
  end loop;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', poster)::text, true);
  update public.vendors set shop_name = '投稿担当の変更' where id = pending;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception '投稿担当の自店舗編集: 期待 0 件, 実測 % 件', affected;
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', editor)::text, true);
  update public.vendors set shop_name = '編集後テスト店' where id = pending;
  get diagnostics affected = row_count;
  if affected <> 1 then
    raise exception '編集担当の自店舗編集: 期待 1 件, 実測 % 件', affected;
  end if;

  -- 公開中の他店舗は閲覧できても編集はできない。
  update public.vendors set shop_name = '他店舗の変更' where id = listed;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception '編集担当の他店舗編集: 期待 0 件, 実測 % 件', affected;
  end if;

  begin
    update public.vendors set listing_status = 'allowed' where id = pending;
    raise exception '編集担当の掲載許可変更: 期待 42501, 実測 拒否なし';
  exception when insufficient_privilege then
    null;
  end;
  reset role;

  if not exists (select 1 from public.vendors where id = pending and shop_name = '編集後テスト店' and listing_status = 'pending')
     or not exists (select 1 from public.vendors where id = listed and shop_name = '公開テスト店' and listing_status = 'allowed') then
    raise exception '保存結果が不一致: 自店舗の店名だけが変わり、掲載状態と他店舗は変わらないこと';
  end if;
end $$;

rollback;
