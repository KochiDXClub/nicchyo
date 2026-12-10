-- 商品の移行期間の同期（vendors の配列 → products）を直す（DB設計の見直し・商品 2/4 の前提）。
--
-- 20261208140000_products_as_source_of_truth_expand.sql のトリガー sync_products_from_vendor は、
-- 配列（main_products）が空の店舗でも同期を流し、products の並び順（sort_order）をすべて null にしていた。
-- 移行では「配列が空の店舗は、既存の行に並び順を振る」（旧来の画面の「配列が空なら products の行を全部出す」と
-- 同じ見え方）にしているので、読み取りを products に切り替えると、そうした店舗を一度保存しただけで
-- 地図・AI 案内から商品が消える。現場の編集画面・店舗編集は保存のたびに値段を `?? {}` で送るので、
-- 店名だけ直した保存でも、値段が null → {} に「変わった」としてトリガーが動いていた（#1362 のレビュー）。
--
-- 直すこと:
--   1. 配列に名前が1つも無いときは sort_order に触らない。値段だけを、同じ名前の今ある行に写す（看板の印は今までどおり）。
--   2. トリガーの変化の判定で、値段・配列の null と空、看板の null と空白を同じとみなす。
--   3. 20261208140000 だけが適用されていた間に、配列が空の店舗が保存されて並び順が全部消えていたら、振り直す。
--      20261208140000 の移行と同じく、地図と同じ id 順に振る。行の一部にでも並び順が残っている店舗には触らない
--      （どれが一覧に出る行か分からないので）。何度流しても同じ結果になる。
--      本番（main）には 20261208140000 がまだ入っていないので、本番では対象は0件の見込み。
--      develop のプレビューの DB など、20261208140000 だけが先に流れた DB のためのもの（#1362 のレビュー）。
--
-- 確かめ方: supabase/tests/products_sync_from_vendor.sql（Migrations Check で流す）。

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

  -- 配列が空（名前が1つも無い）: 並び順はそのまま。値段は、同じ名前の今ある行にだけ写す
  if cardinality(v_listed) = 0 then
    update public.products p
       set price = case when jsonb_typeof(v_prices -> p.name) = 'number'
                        then round((v_prices ->> p.name)::numeric)::integer end
     where p.vendor_id = p_vendor_id
       and v_prices ? p.name
       and p.price is distinct from case when jsonb_typeof(v_prices -> p.name) = 'number'
                                         then round((v_prices ->> p.name)::numeric)::integer end;
  end if;

  -- 一覧から外れた行は、一覧に出さない行にする（配列が空のときは触らない）
  if cardinality(v_listed) > 0 then
    update public.products p
       set sort_order = null
     where p.vendor_id = p_vendor_id
       and p.sort_order is not null
       and not (p.name = any(v_listed));
  end if;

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

revoke execute on function public.sync_products_from_vendor(uuid) from public, anon, authenticated;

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
  return null;
end;
$$;

revoke execute on function public.sync_products_from_vendor_trigger() from public, anon, authenticated;

-- ── 3. 20261208140000 のトリガーで並び順が全部消えた、配列が空の店舗を直す ──────────────
update public.products p
   set sort_order = numbered.ord
  from (
    select p2.id, row_number() over (partition by p2.vendor_id order by p2.id) as ord
    from public.products p2
    join public.vendors v on v.id = p2.vendor_id
    where cardinality(coalesce(v.main_products, '{}')) = 0
      and not exists (
        select 1 from public.products p3
        where p3.vendor_id = p2.vendor_id
          and p3.sort_order is not null
      )
  ) as numbered
 where p.id = numbered.id
   and p.sort_order is null;
