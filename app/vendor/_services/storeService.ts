import { createClient } from "@/utils/supabase/client";
import {
  createPanoramaThumbnailFromUrl,
  createStoreImages,
  imageUploadInfo,
  resizeImageToBlob,
  STORE_IMAGE_CONFIG,
} from "@/lib/image/clientCompression";
import type { ShopImageKind } from "@/lib/shopImages";
import { listedProducts, type ListedProductRow } from "@/lib/shops/productList";
import type { Store, PaymentMethod, RainPolicy } from "../_types";

export type Category = { id: string; name: string };

export async function fetchCategories(): Promise<Category[]> {
  const supabase = createClient();
  const { data } = await supabase.from("categories").select("id, name").order("name");
  return (data as Category[]) ?? [];
}

export async function fetchVendorStore(vendorId: string): Promise<Store | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("vendors")
    .select("id, shop_name, category_id, style, style_tags, payment_methods, rain_policy, schedule, shop_image_url, sns_instagram, sns_x, sns_hp, business_hours_start, business_hours_end")
    .eq("id", vendorId)
    .single();

  if (error || !data) return null;

  // 店主名は vendors から分離済み（公開可否は本人が管理する）
  const { data: ownerProfile } = await supabase
    .from("vendor_owner_profiles")
    .select("owner_name, is_public")
    .eq("vendor_id", vendorId)
    .maybeSingle();

  // 主な商品（名前・並び順・値段）は products の sort_order のある行が正本
  // 読めなかったときに空の一覧で編集させると、保存で商品が全部消えるので、店舗ごと読めなかった扱いにする
  const { data: productRows, error: productsError } = await supabase
    .from("products")
    .select("name, sort_order, price")
    .eq("vendor_id", vendorId);
  if (productsError) return null;
  const listed = listedProducts((productRows ?? []) as ListedProductRow[]);

  return {
    id: data.id,
    vendor_id: data.id,
    name: data.shop_name ?? "",
    owner_name: ownerProfile?.owner_name ?? "",
    owner_name_public: ownerProfile?.is_public ?? false,
    category_id: (data.category_id as string) ?? "",
    style: (data.style as string) ?? "",
    style_tags: (data.style_tags as string[]) ?? [],
    main_products: listed.names,
    main_product_prices: listed.prices,
    payment_methods: ((data.payment_methods as string[]) ?? []) as PaymentMethod[],
    rain_policy: ((data.rain_policy as string) ?? "undecided") as RainPolicy,
    schedule: (data.schedule as string[]) ?? [],
    shop_image_url: (data.shop_image_url as string) ?? undefined,
    sns_instagram: (data.sns_instagram as string) ?? undefined,
    sns_x: (data.sns_x as string) ?? undefined,
    sns_hp: (data.sns_hp as string) ?? undefined,
    business_hours_start: (data.business_hours_start as string) ?? undefined,
    business_hours_end: (data.business_hours_end as string) ?? undefined,
  };
}

/** 写真の API（app/api/vendor/store-image・product-image）の失敗。message は画面にそのまま出せる文言 */
export class StoreImageRequestError extends Error {}

async function imageApiRequest(
  path: "/api/vendor/store-image" | "/api/vendor/product-image",
  init: RequestInit,
  fallback: string,
): Promise<{ url?: string; kind?: ShopImageKind }> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, credentials: "same-origin" });
  } catch {
    throw new StoreImageRequestError(fallback);
  }
  const body = (await response.json().catch(() => null)) as { error?: string; url?: string; kind?: ShopImageKind } | null;
  if (!response.ok) throw new StoreImageRequestError(body?.error ?? fallback);
  return body ?? {};
}

const storeImageRequest = (init: RequestInit, fallback: string) =>
  imageApiRequest("/api/vendor/store-image", init, fallback);

/**
 * 商品の行に写真を置く。ブラウザで 1200px の WebP に縮めてから送る。
 * 置き場所（R2 か Supabase Storage か）と商品の行の URL の保存は、サーバーが行う。保存した URL を返す
 */
export async function saveProductImage(vendorId: string, productId: string, file: File): Promise<string> {
  const blob = await resizeImageToBlob(file, STORE_IMAGE_CONFIG.main);
  const form = new FormData();
  form.append("vendorId", vendorId);
  form.append("productId", productId);
  form.append("photo", blob, `photo.${imageUploadInfo(blob).ext}`);
  const { url } = await imageApiRequest("/api/vendor/product-image", { method: "POST", body: form }, "商品の写真を保存できませんでした。");
  if (!url) throw new StoreImageRequestError("商品の写真を保存できませんでした。");
  return url;
}

/**
 * 外した商品（行を消した・写真の URL を空にした）の写真ファイルを消す。
 * 消せなくても保存自体は成功させたいので、失敗は握りつぶす（どの行からも指されないファイルが残るだけ）
 */
export async function cleanupProductImage(vendorId: string, productId: string): Promise<void> {
  await imageApiRequest(
    "/api/vendor/product-image",
    { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vendorId, productId }) },
    "",
  ).catch(() => undefined);
}

/**
 * 店舗写真を保存する。ブラウザでメイン用(1200px。全周写真は2400px)とサムネイル用に縮め、
 * 全周写真のサムネイルは中央の高さを thumbCenter の位置で切り出して、サーバーに送る。
 * 置き場所（R2 か Supabase Storage か）と店舗の URL の保存は、サーバーが行う。保存した URL を返す
 */
export async function saveStoreImage(
  vendorId: string,
  file: File,
  options: { kind?: ShopImageKind; thumbCenter?: number } = {}
): Promise<string> {
  const { mainBlob, thumbBlob } = await createStoreImages(file, options);
  const form = new FormData();
  form.append("vendorId", vendorId);
  form.append("main", mainBlob, `main.${imageUploadInfo(mainBlob).ext}`);
  form.append("thumb", thumbBlob, `thumb.${imageUploadInfo(thumbBlob).ext}`);
  form.append("kind", options.kind ?? "normal");
  const { url } = await storeImageRequest({ method: "POST", body: form }, "写真を保存できませんでした。");
  if (!url) throw new StoreImageRequestError("写真を保存できませんでした。");
  return url;
}

/**
 * 登録済みの全周写真のサムネイルだけを、新しい切り取り位置で作り直す。メインの写真と種類は変えない。
 * 店舗の URL の保存はサーバーが行う
 */
export async function recropStoreThumbnail(vendorId: string, sourceUrl: string, center: number): Promise<string> {
  const thumbBlob = await createPanoramaThumbnailFromUrl(sourceUrl, center);
  const form = new FormData();
  form.append("vendorId", vendorId);
  form.append("sourceUrl", sourceUrl);
  form.append("thumb", thumbBlob, `thumb.${imageUploadInfo(thumbBlob).ext}`);
  const { url } = await storeImageRequest({ method: "POST", body: form }, "サムネイルを保存できませんでした。");
  if (!url) throw new StoreImageRequestError("サムネイルを保存できませんでした。");
  return url;
}

/** 店舗写真を外す（種類も普通の写真に戻し、写真のファイルも消す） */
export async function removeStoreImage(vendorId: string): Promise<void> {
  await storeImageRequest(
    { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vendorId }) },
    "写真を外せませんでした。",
  );
}

export async function saveVendorStore(
  vendorId: string,
  store: Omit<Store, "id" | "vendor_id">
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("vendors")
    .update({
      shop_name: store.name,
      category_id: store.category_id || null,
      style: store.style,
      style_tags: store.style_tags,
      main_products: store.main_products,
      main_product_prices: store.main_product_prices,
      payment_methods: store.payment_methods,
      rain_policy: store.rain_policy,
      schedule: store.schedule,
      shop_image_url: store.shop_image_url ?? null,
      sns_instagram: store.sns_instagram ?? null,
      sns_x: store.sns_x ?? null,
      sns_hp: store.sns_hp ?? null,
      business_hours_start: store.business_hours_start ?? null,
      business_hours_end: store.business_hours_end ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", vendorId);

  if (error) throw error;

  const { error: ownerProfileError } = await supabase
    .from("vendor_owner_profiles")
    .upsert(
      {
        vendor_id: vendorId,
        owner_name: store.owner_name ?? null,
        is_public: store.owner_name_public ?? false,
      },
      { onConflict: "vendor_id" }
    );

  if (ownerProfileError) throw ownerProfileError;
}
