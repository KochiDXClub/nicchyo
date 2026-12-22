import "server-only";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sniffImageType, type SniffedImageType } from "@/lib/admin/imageSniff";
import { STORE_IMAGE_CONFIG, type ResizeOptions } from "@/lib/image/clientCompression";
import { isEquirectangularPhoto } from "@/lib/image/panorama";
import { isSupabaseStoreMainImage, normalizeShopImageKind, type ShopImageKind } from "@/lib/shopImages";
import { publicMediaKeys } from "./keys";
import { prunePublicPrefix } from "./prune";
import type { R2Storage } from "./r2.server";
import { pruneStoreImages, putStoreImages, replaceStoreThumb } from "./storeImages.server";

/**
 * 店舗写真（メインとサムネイル）の保存・切り直し・削除。運営の代理アップロード（app/api/admin/shops/[id]/image）と
 * 出店者本人の保存（app/api/vendor/store-image）が同じ処理を使う。
 *
 * R2 が使えるとき（getR2() が null でない）は R2 の公開バケットの shops/{店舗}/store/ に、使えなければ
 * Supabase Storage の vendor-images/{店舗}/store-main.webp と store-thumb.webp に置く。
 * DB の店舗の URL は呼び出し側が保存し、保存できたら finalize() で古い写真を消す。
 */

export const SHOP_IMAGE_BUCKET = "vendor-images";
/** バケットの上限（5MB）に合わせる。メインとサムネイルの 2 枚ぶん */
export const SHOP_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/**
 * 本文全体の上限。ただし本番（Vercel）では、関数に届く本文はおよそ 4.5MB までで、超えると Vercel が JSON でない 413 を返す。
 * ブラウザで 2400px に縮めてから送るので、ふだん届くのは 1〜2MB 程度。ここはそれ以外の環境での上限
 */
export const SHOP_IMAGE_MAX_REQUEST_BYTES = (SHOP_IMAGE_MAX_BYTES + 1024 * 1024) * 2;
/** 極端に大きな画像で、メモリを使い切られないようにする（商品写真の保存と同じ） */
const MAX_INPUT_PIXELS = 24_000_000;

export class ShopImageInputError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413,
  ) {
    super(message);
  }
}

/**
 * WebP でなければ、ブラウザでの縮小と同じ大きさ・画質の WebP にする。
 * WebP を書き出せないブラウザ（iPhone の Safari など）からは JPEG や PNG で届く。
 * そのまま置くと、サムネイルが store-thumb.webp の名前で置けず、地図の丸窓が重いメインの写真を読みに行く
 */
async function ensureWebp(bytes: Uint8Array, type: SniffedImageType, options: ResizeOptions): Promise<Uint8Array> {
  // ブラウザで縮めた WebP は画質を落とさないようそのまま置く。ただし縮めた大きさを超えるもの（直接送られたものなど）は縮める
  if (type === "image/webp") {
    const meta = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if ((meta.width ?? Infinity) <= options.maxDimension && (meta.height ?? Infinity) <= options.maxDimension) return bytes;
  }
  return sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize(options.maxDimension, options.maxDimension, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: Math.round(options.quality * 100) })
    .toBuffer();
}

export type PreparedShopImage = { kind: ShopImageKind; mainWebp: Uint8Array; thumbWebp: Uint8Array | null };

/**
 * 届いたメインとサムネイルを確かめて WebP にそろえる。形式は Content-Type ではなく中身から判定する。
 * 全周写真は横:縦 = 2:1 の写真だけ（そうでない写真に全周のラベルが付くと、来訪者の画面で歪んで見える）。
 * サムネイルが読めなければ null（メインの保存は成功させる）。受け付けられなければ ShopImageInputError を投げる
 */
export async function prepareShopImage(main: Blob, thumb: Blob, rawKind: unknown): Promise<PreparedShopImage> {
  if (main.size > SHOP_IMAGE_MAX_BYTES || thumb.size > SHOP_IMAGE_MAX_BYTES) {
    throw new ShopImageInputError("写真が大きすぎます（5MBまで）", 413);
  }
  const kind = normalizeShopImageKind(rawKind);
  const mainBytes = new Uint8Array(await main.arrayBuffer());
  const thumbBytes = new Uint8Array(await thumb.arrayBuffer());
  const mainType = sniffImageType(mainBytes);
  if (!mainType) throw new ShopImageInputError("写真の形式が正しくありません", 400);
  let mainWebp: Uint8Array;
  try {
    mainWebp = await ensureWebp(mainBytes, mainType, kind === "panorama" ? STORE_IMAGE_CONFIG.panoramaMain : STORE_IMAGE_CONFIG.main);
  } catch {
    throw new ShopImageInputError("写真を読み込めませんでした", 400);
  }
  if (kind === "panorama") {
    const meta = await sharp(mainWebp).metadata().catch(() => null);
    if (!meta?.width || !meta.height || !isEquirectangularPhoto(meta.width, meta.height)) {
      throw new ShopImageInputError("全周写真は、横:縦が 2:1 の写真だけ登録できます", 400);
    }
  }
  const thumbType = sniffImageType(thumbBytes);
  const thumbWebp = thumbType
    ? await ensureWebp(thumbBytes, thumbType, kind === "panorama" ? STORE_IMAGE_CONFIG.panoramaThumbnail : STORE_IMAGE_CONFIG.thumbnail).catch(() => null)
    : null;
  return { kind, mainWebp, thumbWebp };
}

/** 全周写真の切り直しで届いたサムネイルを確かめて WebP にそろえる */
export async function prepareShopThumb(thumb: Blob): Promise<Uint8Array> {
  if (thumb.size > SHOP_IMAGE_MAX_BYTES) throw new ShopImageInputError("写真が大きすぎます（5MBまで）", 413);
  const bytes = new Uint8Array(await thumb.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) throw new ShopImageInputError("写真の形式が正しくありません", 400);
  try {
    return await ensureWebp(bytes, type, STORE_IMAGE_CONFIG.panoramaThumbnail);
  } catch {
    throw new ShopImageInputError("写真を読み込めませんでした", 400);
  }
}

export type WrittenShopImage = {
  /** 店舗に保存する URL */
  url: string;
  /** 店舗の URL を保存できたあとに呼ぶ。古い写真を片付ける（失敗しても投げない） */
  finalize: () => Promise<void>;
};

/** 置けなかったとき。呼び出し側は 500 にする */
export class ShopImageStoreError extends Error {}

const noop = async () => undefined;

/** メインとサムネイルを置く */
export async function writeShopImage(
  db: SupabaseClient,
  r2: R2Storage | null,
  vendorId: string,
  image: PreparedShopImage,
  logPrefix: string,
): Promise<WrittenShopImage> {
  if (!image.thumbWebp) console.warn(`${logPrefix} サムネイルを読み込めなかったので保存しませんでした`);

  // R2: 版付きのキーなので ?v= は付けない。店舗の URL を更新してから古い写真を消す
  if (r2) {
    const stored = await putStoreImages(r2, vendorId, { bytes: image.mainWebp, contentType: "image/webp" }, image.thumbWebp).catch(
      () => null,
    );
    if (!stored) throw new ShopImageStoreError("R2 put failed");
    return { url: stored.url, finalize: () => pruneStoreImages(r2, vendorId, stored.mainKey) };
  }

  const mainPath = `${vendorId}/store-main.webp`;
  const storage = db.storage.from(SHOP_IMAGE_BUCKET);
  const mainResult = await storage.upload(mainPath, image.mainWebp, { contentType: "image/webp", upsert: true });
  if (mainResult.error) throw new ShopImageStoreError(mainResult.error.message);
  if (image.thumbWebp) {
    const thumbResult = await storage.upload(`${vendorId}/store-thumb.webp`, image.thumbWebp, {
      contentType: "image/webp",
      upsert: true,
    });
    if (thumbResult.error) console.warn(`${logPrefix} サムネイルの保存に失敗しました:`, thumbResult.error.message);
  }

  // 今回のもの以外の store-main.*（形式が変わったときの前回分）を消す。消せなくても保存自体は成功
  try {
    const { data: files } = await storage.list(vendorId);
    const stale = (files ?? [])
      .filter((f) => f.name.startsWith("store-main.") && `${vendorId}/${f.name}` !== mainPath)
      .map((f) => `${vendorId}/${f.name}`);
    if (stale.length > 0) await storage.remove(stale);
  } catch (error) {
    console.warn(`${logPrefix} 古い写真の掃除に失敗しました:`, error);
  }

  // 同じ名前で上書きするので、URL を変えないと CDN とブラウザが前の写真を返し続ける
  return { url: `${storage.getPublicUrl(mainPath).data.publicUrl}?v=${Date.now()}`, finalize: noop };
}

/**
 * 登録済みの全周写真の、サムネイルだけを差し替える。
 * 今のメインが R2 にあれば R2 で（メインも新しい版のキーに写す）、そうでなければ Supabase で差し替え、
 * メインの URL の版（?v=）だけ新しくして、古いサムネイルが出続けないようにする
 */
/** URL が Supabase Storage の vendor-images/{この店舗}/store-main.* を指しているか */
function isOwnSupabaseStoreMain(url: string, vendorId: string): boolean {
  const path = url.split("?")[0];
  return isSupabaseStoreMainImage(path) && path.includes(`/${SHOP_IMAGE_BUCKET}/${vendorId}/store-main.`);
}

export async function writeShopThumb(
  db: SupabaseClient,
  r2: R2Storage | null,
  vendorId: string,
  currentUrl: string,
  thumbWebp: Uint8Array,
): Promise<WrittenShopImage> {
  if (r2) {
    const stored = await replaceStoreThumb(r2, vendorId, currentUrl, thumbWebp).catch(() => undefined);
    if (stored === undefined) throw new ShopImageStoreError("R2 thumbnail replace failed");
    if (stored) return { url: stored.url, finalize: () => pruneStoreImages(r2, vendorId, stored.mainKey) };
    // まだ Supabase Storage にある写真は、そのまま Supabase で差し替える
  }
  // Supabase に置くサムネイル（{店舗}/store-thumb.webp）が使われるのは、メインがこの店舗の store-main.* のときだけ。
  // それ以外（R2 が使えないときの R2 の写真、外部や古い形式の URL）に置いても丸窓は変わらないので、成功にしない
  if (!isOwnSupabaseStoreMain(currentUrl, vendorId)) {
    throw new ShopImageInputError("この写真のサムネイルは切り直せません。写真を選び直してください", 400);
  }
  const result = await db.storage
    .from(SHOP_IMAGE_BUCKET)
    .upload(`${vendorId}/store-thumb.webp`, thumbWebp, { contentType: "image/webp", upsert: true });
  if (result.error) throw new ShopImageStoreError(result.error.message);
  return { url: `${currentUrl.split("?")[0]}?v=${Date.now()}`, finalize: noop };
}

/**
 * 店舗写真を消す（Supabase の store-main.* と store-thumb.webp、R2 の shops/{店舗}/store/ の下すべて）。
 * 店舗の URL を空にしたあとに呼ぶ。消し切れたかを返し、失敗しても投げない
 */
export async function removeShopImages(db: SupabaseClient, r2: R2Storage | null, vendorId: string): Promise<boolean> {
  let cleaned = true;
  try {
    const storage = db.storage.from(SHOP_IMAGE_BUCKET);
    const { data, error } = await storage.list(vendorId);
    if (error) throw error;
    const paths = (data ?? [])
      .map((file) => file.name)
      .filter((name) => name.startsWith("store-main.") || name === "store-thumb.webp")
      .map((name) => `${vendorId}/${name}`);
    if (paths.length > 0) {
      const removed = await storage.remove(paths);
      if (removed.error) throw removed.error;
    }
  } catch (error) {
    console.warn("[objectStorage/shopImageWrite] 店舗写真を消せませんでした:", error);
    cleaned = false;
  }
  if (r2 && !(await prunePublicPrefix(r2, `${publicMediaKeys.shopPrefix(vendorId)}store/`))) cleaned = false;
  return cleaned;
}
