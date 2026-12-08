-- 商品の正本を products テーブルにする（DB設計の見直し・商品 1/4: expand）。
--
-- 背景:
--   1つの商品の情報が、商品名をつなぎ役にして散らばっている。
--     - 名前と並び順 … vendors.main_products（text[]）
--     - 値段         … vendors.main_product_prices（{"商品名": 値段}）
--     - 写真・説明・旬 … products の行（旬は products.id で紐づく）
--     - 看板商品     … vendors.signature_product_name（商品名の文字列）
--   名前を変えると写真・説明・旬・看板が外れる、商品を id で指せない（#503）といった問題がある。
--
-- このマイグレーションでやること:
--   1. products に並び順（sort_order）と看板商品の印（is_signature）を足す。
--      sort_order が null の行は「主な商品の一覧には出さない行」（今週の商品の写真のためだけの行など）。
--   2. vendors の配列から products を埋める（行の無い商品名は行を作る。値段・並び順・看板を写す）。
--   3. 移行のあいだ、vendors の配列が書き換わったら products に写すトリガーを置く。
--      書き込み側（出店者の質問画面・店舗編集・現場登録・地図編集の SQL 関数）を products に切り替えるまでの橋渡し。
--      読み取り側を先に products へ切り替えても、どの書き込み経路からの変更も products に届く。
--
-- 後方互換: 列を足すだけで、配列はそのまま残る。旧コード（main）でも動く。
--   トリガーが作る行は、旧コードの「同じ名前の行を探し、無ければ作る」処理とぶつからない
--   （どの経路も、vendors の更新より前に products の行を作っている）。
-- 後続: 商品 2/4（読み取りの切替）、3/4（書き込みの切替）、4/4（配列とトリガーの削除。次のリリース後）。

-- ── 1. 列 ─────────────────────────────────────────────────────────────

alter table public.products
  add column if not exists sort_order integer,
  add column if not exists is_signature boolean not null default false;

comment on column public.products.sort_order is
  '主な商品の一覧での並び順（1 から）。null は一覧に出さない行（今週の商品の写真のためだけの行など）。';
comment on column public.products.is_signature is
  '看板商品の印。店舗ごとに1件まで。';
comment on column public.products.price is
  '値段（円）。null は未設定。';

create index if not exists products_vendor_sort_order_idx
  on public.products (vendor_id, sort_order)
  where sort_order is not null;

-- ── 2. 配列から products に写す関数 ──────────────────────────────────────

-- 1店舗ぶんを、vendors の main_products / main_product_prices / signature_product_name に合わせる。
-- 変わる行だけ書く（products の updated_at は地図のキャッシュの差分に使うので、無駄に進めない）。
-- 行は消さない（説明・旬・写真を持つ行があるため。一覧から外れた行は sort_order を null にする）。
create or replace function public.sync_products_from_vendor(p_vendor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_names     text[];
  v_prices    jsonb;
  v_signature text;
  v_listed    text[] := '{}';
  v_raw       text;
  v_name      text;
  v_ord       integer := 0;
  v_price     integer;
  v_sig_id    uuid;
begin
  select coalesce(v.main_products, '{}'),
         coalesce(v.main_product_prices, '{}'::jsonb),
         nullif(btrim(v.signature_product_name), '')
    into v_names, v_prices, v_signature
  from public.vendors v
  where v.id = p_vendor_id;
  if not found then
    return;
  end if;

  foreach v_raw in array v_names loop
    v_name := btrim(v_raw);
    -- 空の名前と、同じ名前の2回目以降は飛ばす
    continue when v_name = '' or v_name = any(v_listed);
    v_listed := v_listed || v_name;
    v_ord := v_ord + 1;
    v_price := case
      when jsonb_typeof(v_prices -> v_raw) = 'number' then round((v_prices ->> v_raw)::numeric)::integer
      when jsonb_typeof(v_prices -> v_name) = 'number' then round((v_prices ->> v_name)::numeric)::integer
    end;

    if exists (select 1 from public.products p where p.vendor_id = p_vendor_id and p.name = v_name) then
      update public.products p
         set sort_order = v_ord, price = v_price
       where p.vendor_id = p_vendor_id
         and p.name = v_name
         and (p.sort_order is distinct from v_ord or p.price is distinct from v_price);
    else
      insert into public.products (vendor_id, name, sort_order, price)
      values (p_vendor_id, v_name, v_ord, v_price);
    end if;
  end loop;

  -- 一覧から外れた行は、一覧に出さない行にする
  update public.products p
     set sort_order = null
   where p.vendor_id = p_vendor_id
     and p.sort_order is not null
     and not (p.name = any(v_listed));

  -- 看板商品の印。同じ名前の行が重なっていても1件だけに付ける
  if v_signature is not null then
    select p.id into v_sig_id
    from public.products p
    where p.vendor_id = p_vendor_id and p.name = v_signature
    order by p.created_at nulls last, p.id
    limit 1;
  end if;

  update public.products p
     set is_signature = false
   where p.vendor_id = p_vendor_id
     and p.is_signature
     and p.id is distinct from v_sig_id;

  if v_sig_id is not null then
    update public.products p
       set is_signature = true
     where p.id = v_sig_id
       and not p.is_signature;
  end if;
end;
$$;

-- 呼ぶのはトリガーとこのマイグレーションだけ。RPC として誰でも叩けるようにはしない
revoke execute on function public.sync_products_from_vendor(uuid) from public, anon, authenticated;

-- ── 3. 既存の店舗を埋める ─────────────────────────────────────────────

-- 全店舗を配列に合わせる。このマイグレーションと、ローカルの seed（supabase/seed.sql）から呼ぶ。
create or replace function public.backfill_products_from_vendors()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- 配列が空の店舗は、今の画面（配列が空なら products の行をそのまま出す）と同じ見え方になるよう、
  -- 既存の行に並び順を振る（地図と同じ id 順）。配列の無い店舗に同期を流すと全部の行が一覧から外れるので流さない。
  update public.products p
     set sort_order = numbered.ord
    from (
      select p2.id, row_number() over (partition by p2.vendor_id order by p2.id) as ord
      from public.products p2
      join public.vendors v on v.id = p2.vendor_id
      where cardinality(coalesce(v.main_products, '{}')) = 0
    ) as numbered
   where p.id = numbered.id
     and p.sort_order is null;

  for v_id in
    select v.id from public.vendors v
    where cardinality(coalesce(v.main_products, '{}')) > 0
  loop
    perform public.sync_products_from_vendor(v_id);
  end loop;

  -- 配列が空の店舗の看板商品（同じ名前の行の最初の1件）
  update public.products p
     set is_signature = true
    from (
      select distinct on (p2.vendor_id) p2.id
      from public.products p2
      join public.vendors v on v.id = p2.vendor_id
      where cardinality(coalesce(v.main_products, '{}')) = 0
        and p2.name = nullif(btrim(v.signature_product_name), '')
      order by p2.vendor_id, p2.created_at nulls last, p2.id
    ) as sig
   where p.id = sig.id
     and not p.is_signature;
end;
$$;

revoke execute on function public.backfill_products_from_vendors() from public, anon, authenticated;

select public.backfill_products_from_vendors();

-- 看板商品は店舗ごとに1件まで（埋めたあとに作る）
create unique index if not exists products_one_signature_per_vendor
  on public.products (vendor_id)
  where is_signature;

-- ── 4. 移行のあいだの橋渡し（vendors の配列 → products） ────────────────────

create or replace function public.sync_products_from_vendor_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.main_products is not distinct from old.main_products
     and new.main_product_prices is not distinct from old.main_product_prices
     and new.signature_product_name is not distinct from old.signature_product_name then
    return null;
  end if;
  perform public.sync_products_from_vendor(new.id);
  return null;
end;
$$;

revoke execute on function public.sync_products_from_vendor_trigger() from public, anon, authenticated;

drop trigger if exists sync_products_from_vendor on public.vendors;
create trigger sync_products_from_vendor
  after insert or update of main_products, main_product_prices, signature_product_name on public.vendors
  for each row
  execute function public.sync_products_from_vendor_trigger();
