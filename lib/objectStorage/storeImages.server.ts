import "server-only";
import { createHash } from "node:crypto";
import { toStoreThumbUrl } from "@/lib/shopImages";
import { publicMediaKeys } from "./keys";
import type { R2Storage } from "./r2.server";

/**
 * 店舗写真（メインとサムネイル）を R2 の公開バケットに置く。
 *
 * キーは shops/{店舗}/store/main-{版}.{ext} と thumb-{版}.webp。版は中身のハッシュなので、
 * 写真を差し替えると URL も変わり、1年キャッシュしても古い写真は出ない（?v= は付けない）。
 * サムネイルの URL は lib/shopImages.ts の toStoreThumbUrl がメインの URL から組み立てる。
 */

const IMAGE_EXTENSIONS: Record<string, "webp" | "jpg" | "png"> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

/** 中身から版を作る（SHA-256 の先頭16文字） */
export function contentVersion(...parts: Uint8Array[]): string {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return hash.digest("hex").slice(0, 16);
}

export type StoredStoreImage = {
  /** 店舗に保存するメイン写真の URL */
  url: string;
  mainKey: string;
  /** サムネイルを置けたか。置けなくてもメインの保存は成功にする */
  thumbStored: boolean;
};

/**
 * メインとサムネイルを置く。前の写真は消さない（店舗の URL を更新してから pruneStoreImages で消す）。
 * thumb が null なら、メインだけ置く。
 */
export async function putStoreImages(
  r2: R2Storage,
  vendorId: string,
  main: { bytes: Uint8Array; contentType: string },
  thumb: Uint8Array | null,
  // サムネイルの切り取り位置だけ変えた場合も URL が変わるよう、サムネイルも版に含める
  version = thumb ? contentVersion(main.bytes, thumb) : contentVersion(main.bytes),
): Promise<StoredStoreImage> {
  const ext = IMAGE_EXTENSIONS[main.contentType];
  if (!ext) throw new Error(`unsupported store image type: ${main.contentType}`);
  const mainKey = publicMediaKeys.storeImage(vendorId, "main", version, ext);
  await r2.put("public", mainKey, main.bytes, { contentType: main.contentType });
  let thumbStored = false;
  if (thumb) {
    try {
      await r2.put("public", toStoreThumbUrl(mainKey), thumb, { contentType: "image/webp" });
      thumbStored = true;
    } catch (error) {
      console.warn("[objectStorage/storeImages] サムネイルの保存に失敗しました:", error);
    }
  }
  return { url: r2.publicUrl(mainKey), mainKey, thumbStored };
}

/**
 * 全周写真の切り出し位置を直すときなど、メインはそのままでサムネイルだけ差し替える。
 * 版を変えないと同じ URL のまま古いサムネイルがキャッシュに残るので、メインも新しい版のキーに写す。
 * 今の URL が R2 の店舗メイン写真でなければ null（呼び出し側は Supabase Storage の処理を使う）。
 */
export async function replaceStoreThumb(
  r2: R2Storage,
  vendorId: string,
  currentUrl: string,
  thumb: Uint8Array,
): Promise<StoredStoreImage | null> {
  const currentKey = r2.publicKeyFromUrl(currentUrl.split("?")[0]);
  if (!currentKey || !currentKey.startsWith(`${publicMediaKeys.shopPrefix(vendorId)}store/main-`)) return null;
  const current = await r2.get("public", currentKey);
  if (!current) return null;
  const mainBytes = new Uint8Array(await current.body.arrayBuffer());
  const stored = await putStoreImages(
    r2,
    vendorId,
    { bytes: mainBytes, contentType: current.contentType },
    thumb,
    contentVersion(mainBytes, thumb),
  );
  if (!stored.thumbStored) throw new Error("R2 thumbnail put failed");
  return stored;
}

/** これより新しい写真は消さない。同じ店舗へ同時に上げている別の人の写真を消さないため */
export const STORE_IMAGE_PRUNE_GRACE_MS = 15 * 60 * 1000;

/**
 * 店舗の store/ にある、今のメイン（と対応するサムネイル）以外の古い写真を消す。
 * 店舗の URL を新しい写真に更新したあとに呼ぶ。消せなくても例外にしない（週1の掃除で拾う）。
 * 置いてから STORE_IMAGE_PRUNE_GRACE_MS 経っていないものは残す（次の差し替えか週1の掃除で消える）。
 */
export async function pruneStoreImages(
  r2: R2Storage,
  vendorId: string,
  keepMainKey: string,
  now: number = Date.now(),
): Promise<void> {
  try {
    const keep = new Set([keepMainKey, toStoreThumbUrl(keepMainKey)]);
    const objects = await r2.listObjects("public", `${publicMediaKeys.shopPrefix(vendorId)}store/`);
    const stale = objects.filter(
      (object) =>
        !keep.has(object.key) &&
        object.lastModified !== null &&
        now - object.lastModified.getTime() >= STORE_IMAGE_PRUNE_GRACE_MS,
    );
    await r2.deleteMany("public", stale.map((object) => object.key));
  } catch (error) {
    console.warn("[objectStorage/storeImages] 古い店舗写真の掃除に失敗しました:", error);
  }
}
