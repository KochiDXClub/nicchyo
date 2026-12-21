import { createClient } from "@/utils/supabase/client";
import {
  createPanoramaThumbnailFromUrl,
  createStoreImages,
  imageUploadInfo,
} from "@/lib/image/clientCompression";
import { isSupabaseStoreMainImage, type ShopImageKind } from "@/lib/shopImages";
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

export async function uploadStoreImage(
  vendorId: string,
  file: File,
  options: { kind?: ShopImageKind; thumbCenter?: number } = {}
): Promise<string> {
  const supabase = createClient();

  // クライアント側でメイン用(1200px。全周写真は2400px)とサムネ用のWebP画像に圧縮・リサイズ。
  // 全周写真のサムネは、中央の高さを thumbCenter の位置で切り出す
  const { mainBlob, thumbBlob } = await createStoreImages(file, options);

  // WebP を書き出せないブラウザでは JPEG/PNG になるので、実際の形式で保存する
  const main = imageUploadInfo(mainBlob);
  const mainPath = `${vendorId}/store-main.${main.ext}`;
  // サムネイルの URL はメイン画像の URL から store-thumb.webp として組み立てる（lib/shopImages.ts の toStoreThumbUrl）。
  // 名前は固定したまま Content-Type だけ実際の形式に合わせる。ブラウザは Content-Type で画像を読むので表示できる
  const thumbPath = `${vendorId}/store-thumb.webp`;

  // メインとサムネイルを並行アップロード
  const [mainResult, thumbResult] = await Promise.all([
    supabase.storage
      .from("vendor-images")
      .upload(mainPath, mainBlob, { contentType: main.contentType, upsert: true }),
    supabase.storage
      .from("vendor-images")
      .upload(thumbPath, thumbBlob, {
        contentType: imageUploadInfo(thumbBlob).contentType,
        upsert: true,
      }),
  ]);

  if (mainResult.error) throw mainResult.error;
  if (thumbResult.error) {
    console.warn(
      "[uploadStoreImage] サムネイルのアップロードに失敗しました:",
      thumbResult.error.message
    );
  }

  // 今回保存したもの以外の store-main.*（旧形式の .jpg/.png や、形式が変わったときの前回分）を削除
  try {
    const { data: existingFiles } = await supabase.storage
      .from("vendor-images")
      .list(vendorId);

    const legacyFiles = (existingFiles ?? [])
      .filter((f) => f.name.startsWith("store-main."))
      .map((f) => `${vendorId}/${f.name}`)
      .filter((path) => path !== mainPath);

    if (legacyFiles.length > 0) {
      await supabase.storage.from("vendor-images").remove(legacyFiles);
    }
  } catch (cleanErr) {
    console.warn("[uploadStoreImage] 旧店舗画像のクリーンアップに失敗しました:", cleanErr);
  }

  const { data } = supabase.storage.from("vendor-images").getPublicUrl(mainPath);
  // 同じ名前で上書きするので、URL を変えないと CDN とブラウザが前の写真を返し続ける
  return `${data.publicUrl}?v=${Date.now()}`;
}

/**
 * 登録済みの全周写真のサムネイルだけを、新しい切り取り位置で作り直す。メインの写真は変えない。
 * 返す URL は、メインの URL の版（?v=）だけを新しくしたもの。呼び出し側が shop_image_url に保存する
 */
export async function recropStoreThumbnail(vendorId: string, sourceUrl: string, center: number): Promise<string> {
  if (!isSupabaseStoreMainImage(sourceUrl)) {
    throw new Error("この写真のサムネイルはここでは切り直せません");
  }
  const supabase = createClient();
  const thumbBlob = await createPanoramaThumbnailFromUrl(sourceUrl, center);
  const { error } = await supabase.storage
    .from("vendor-images")
    .upload(`${vendorId}/store-thumb.webp`, thumbBlob, {
      contentType: imageUploadInfo(thumbBlob).contentType,
      upsert: true,
    });
  if (error) throw error;
  return `${sourceUrl.split("?")[0]}?v=${Date.now()}`;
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
