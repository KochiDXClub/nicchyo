-- vendor-images の「誰でも見られる」SELECT ポリシーを、店舗メンバー用に置き換える（監査 SEC-DB-05）
--
-- これまで "public can view vendor images"（ロールの指定なし・バケット全体）があり、
-- ログインしていない人でも、すべての店舗フォルダのファイル名を一覧できた
-- （地図への掲載に同意していない店の写真の有無や、商品写真の数まで分かる）。
--
-- 写真の表示には、このポリシーは要らない。公開バケットの公開 URL（/storage/v1/object/public/…）は RLS を通らない。
-- 一方、出店者の画面は Storage の一覧（list）・上書き（upsert）・削除（remove）を本人のセッションで行い、
-- これらは SELECT のポリシーが要る。今は上の公開ポリシーで代わりに通っているので、
-- 置く・上書き・消すのポリシー（20261003100100_rls_use_shop_members.sql）と同じ条件の SELECT を足してから消す。
-- 運営・高知市の画面からの写真の操作は service role で行うので、RLS の影響を受けない。
--
-- inquiries/ フォルダは、restrictive の "no public inquiry image listing"（20261104100000）で引き続き外れる。

drop policy if exists "vendors can view own images" on storage.objects;
create policy "vendors can view own images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'vendor-images'
    and exists (
      select 1 from public.shop_members m
      where m.vendor_id::text = (storage.foldername(name))[1]
        and m.user_id = (select auth.uid())
        and (m.role = 'owner' or public.vendor_image_permission(name) = any (m.permissions))
    )
  );

drop policy if exists "public can view vendor images" on storage.objects;
