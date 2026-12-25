import { publicMediaKeys } from "./keys";
import { prunePublicPrefix } from "./prune";
import type { R2Storage } from "./r2.server";

/**
 * R2 に置いた商品写真（shops/{店舗}/products/{商品}-{版}.{ext}）の扱い。
 * 置くのは運営の API（app/api/admin/shops/[id]/product-image）。キーは lib/objectStorage/keys.ts。
 */

const PRODUCT_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[0-9a-f]{8,64}\.[a-z0-9]+$/;

/**
 * 公開 URL から、自店舗の商品写真のキーを取り出す。形が違えば null。
 * image_url は店舗側の権限でも書き換えられる列なので、自店舗の products/ の下の形に合うものだけを消す対象にする。
 */
export function ownR2ProductImageKey(r2: R2Storage, url: string | null | undefined, vendorId: string): string | null {
  if (!url) return null;
  const key = r2.publicKeyFromUrl(url.split(/[?#]/)[0]);
  if (!key) return null;
  const prefix = `${publicMediaKeys.shopPrefix(vendorId)}products/`;
  return key.startsWith(prefix) && PRODUCT_FILE.test(key.slice(prefix.length)) ? key : null;
}

/**
 * 商品の写真を R2 から消す。
 *   - shops/{店舗}/products/{商品}-*（版違いをすべて）。keepKey は残し、graceMs より新しいものも残す
 *   - imageUrl が指している自店舗の商品写真（商品の行の id が変わって、前の id を指していることがある）
 * 消せなくても例外にせず、消し切れたかを返す。
 */
export async function removeR2ProductImages(
  r2: R2Storage,
  vendorId: string,
  productId: string,
  options: { keepKey?: string; imageUrl?: string | null; graceMs?: number } = {},
): Promise<boolean> {
  const keep = options.keepKey ? [options.keepKey] : [];
  let cleaned = await prunePublicPrefix(r2, publicMediaKeys.productPrefix(vendorId, productId), keep, {
    graceMs: options.graceMs,
  });
  const linked = ownR2ProductImageKey(r2, options.imageUrl, vendorId);
  if (linked && linked !== options.keepKey && !linked.startsWith(publicMediaKeys.productPrefix(vendorId, productId))) {
    try {
      await r2.delete("public", linked);
    } catch (error) {
      console.warn("[objectStorage/productImages] 前の商品写真を消せませんでした:", error);
      cleaned = false;
    }
  }
  return cleaned;
}
