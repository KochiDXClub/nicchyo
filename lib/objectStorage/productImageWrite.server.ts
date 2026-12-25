import "server-only";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sniffImageType } from "@/lib/admin/imageSniff";
import {
  PRODUCT_IMAGE_BUCKET,
  ownProductImagePath,
  productImagePath,
  removeProductImageFiles,
} from "@/lib/admin/productImages";
import { publicMediaKeys } from "./keys";
import { PRUNE_GRACE_MS } from "./prune";
import type { R2Storage } from "./r2.server";
import { contentVersion } from "./storeImages.server";

/**
 * 商品写真の保存。運営の代理アップロード（app/api/admin/shops/[id]/product-image）と
 * 出店者本人の保存（app/api/vendor/product-image）が同じ処理を使う。
 *
 * R2 が使えるとき（getR2() が null でない）は R2 の公開バケットの shops/{店舗}/products/{商品}-{版}.webp に、
 * 使えなければ Supabase Storage の vendor-images/{店舗}/product-{商品}.webp に置く。
 * 商品の行の URL は呼び出し側が保存し、保存できたら finalize()、できなければ rollback() を呼ぶ。
 */

/** 受け取る写真の上限。ブラウザで 1200px に縮めたもの（数百KB）が届く前提。Vercel の本文の上限（約 4.5MB）に収まる値にして、エラーの文言と実際をそろえる */
export const PRODUCT_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const PRODUCT_IMAGE_MAX_REQUEST_BYTES = PRODUCT_IMAGE_MAX_BYTES + 1024 * 1024;
/** 保存する写真の長辺 */
const MAX_DIMENSION = 1200;
const WEBP_QUALITY = 82;
/** 極端に大きな画像で、メモリを使い切られないようにする */
const MAX_INPUT_PIXELS = 24_000_000;

export class ProductImageInputError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413,
  ) {
    super(message);
  }
}

export class ProductImageStoreError extends Error {}

/**
 * 届いた写真を確かめて WebP にする。形式は Content-Type ではなく中身から判定する。
 * 向きを直し、撮影場所などの付随情報は残さない
 */
export async function prepareProductImage(photo: Blob): Promise<Uint8Array> {
  if (photo.size > PRODUCT_IMAGE_MAX_BYTES) throw new ProductImageInputError("写真が大きすぎます（4MBまで）", 413);
  const bytes = new Uint8Array(await photo.arrayBuffer());
  if (!sniffImageType(bytes)) throw new ProductImageInputError("写真の形式が正しくありません", 400);
  try {
    return await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize(MAX_DIMENSION, MAX_DIMENSION, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch {
    throw new ProductImageInputError("写真を読み込めませんでした", 400);
  }
}

/** URL が、その商品の写真ファイル（Supabase の product-{商品}.* か、R2 の products/{商品}-*）を指しているか */
export function pointsToProductFile(url: string | null | undefined, vendorId: string, productId: string): boolean {
  if (!url) return false;
  const path = url.split(/[?#]/)[0];
  const supabaseFile = productImagePath(vendorId, productId).replace(/\.webp$/, ".");
  return path.includes(`/${supabaseFile}`) || path.includes(`/${publicMediaKeys.productPrefix(vendorId, productId)}`);
}

/**
 * 商品の写真を差し替えるとき、前の写真をほかの商品の行も使っているか。
 * 看板商品の名前を変えると、前の看板商品の写真の URL を新しい行が引き継ぐ。ほかの行が使っている写真
 * （この商品の写真ファイルか、前の写真そのもの）を片付けると、その商品の写真が壊れるので、そのときは finalize() を呼ばない
 * （残ったファイルは、どの行からも指されなくなってから片付く）
 */
export function sharedWithOtherProduct(
  rows: { id: string; image_url: string | null }[],
  vendorId: string,
  productId: string,
  previousUrl: string | null | undefined,
): boolean {
  const previousBase = previousUrl?.split("?")[0];
  return rows.some(
    (row) =>
      row.id !== productId &&
      (pointsToProductFile(row.image_url, vendorId, productId) ||
        (!!previousBase && row.image_url?.split("?")[0] === previousBase)),
  );
}

export type WrittenProductImage = {
  url: string;
  /** 商品の行の URL を保存できなかったとき。参照されない写真を残さない（前の写真は消さない） */
  rollback: () => Promise<void>;
  /** 商品の行の URL を保存できたあと。前の写真（別の形式・前の版・前の商品 id のもの）を片付け、消し切れたかを返す */
  finalize: () => Promise<boolean>;
};

/**
 * 商品写真を置く。previousUrl は商品の行が今指している URL（片付けの対象にする。
 * ほかの行と共有している写真を消さないよう、呼び出し側で共有していないものだけを渡す）
 */
export async function writeProductImage(
  db: SupabaseClient,
  r2: R2Storage | null,
  vendorId: string,
  productId: string,
  webp: Uint8Array,
  previousUrl: string | null | undefined,
): Promise<WrittenProductImage> {
  if (r2) {
    // 中身の版入りのキーに置く（上書きしないので ?v= は要らない）
    const key = publicMediaKeys.productImage(vendorId, productId, contentVersion(webp), "webp");
    try {
      await r2.put("public", key, webp, { contentType: "image/webp" });
    } catch (error) {
      throw new ProductImageStoreError(error instanceof Error ? error.message : "R2 put failed");
    }
    return {
      url: r2.publicUrl(key),
      // 置いた写真はここでは消さない。中身の版のキーは、同じ写真を同時に上げた別のリクエストが
      // 保存した URL と同じことがある。参照されずに残ったものは、次の差し替えの掃除か週1の掃除で消える
      rollback: async () => undefined,
      // Supabase に残っている前の写真と、R2 の前の版を片付ける
      finalize: () =>
        removeProductImageFiles(db, vendorId, productId, {
          imageUrl: previousUrl,
          r2,
          keepR2Key: key,
          r2GraceMs: PRUNE_GRACE_MS,
        }),
    };
  }

  const path = productImagePath(vendorId, productId);
  const storage = db.storage.from(PRODUCT_IMAGE_BUCKET);
  const upload = await storage.upload(path, webp, { contentType: "image/webp", upsert: true });
  if (upload.error) throw new ProductImageStoreError(upload.error.message);
  return {
    // 同じ名前で上書きしても、ブラウザが古い写真を出し続けないよう版を付ける
    url: `${storage.getPublicUrl(path).data.publicUrl}?v=${Date.now()}`,
    rollback: async () => {
      if (ownProductImagePath(previousUrl, vendorId) !== path) {
        await storage.remove([path]).catch(() => undefined);
      }
    },
    // URL を書けてから片付ける。先に消すと、書き損ねたときに壊れた URL が残る
    finalize: () => removeProductImageFiles(db, vendorId, productId, { keepPath: path, imageUrl: previousUrl }),
  };
}
