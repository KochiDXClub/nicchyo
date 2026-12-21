import type { R2Storage } from "./r2.server";

/**
 * 差し替えのあとの掃除で、これより新しいファイルは消さない。
 * 同じ店舗・商品へ同時に上げている別のリクエストのファイルを消さないため（残ったものは次の差し替えか週1の掃除で消える）
 */
export const PRUNE_GRACE_MS = 15 * 60 * 1000;

/**
 * 公開バケットの prefix の下で、keep 以外のファイルを消す。
 * graceMs を渡すと、置いてからその時間が経っていないもの（と時刻の分からないもの）は残す。
 * 消せなくても例外にせず、消し切れたかを返す。
 */
export async function prunePublicPrefix(
  r2: R2Storage,
  prefix: string,
  keep: Iterable<string> = [],
  { graceMs = 0, now = Date.now() }: { graceMs?: number; now?: number } = {},
): Promise<boolean> {
  try {
    const kept = new Set(keep);
    const objects = await r2.listObjects("public", prefix);
    const stale = objects.filter(
      (object) =>
        !kept.has(object.key) &&
        (graceMs <= 0 || (object.lastModified !== null && now - object.lastModified.getTime() >= graceMs)),
    );
    await r2.deleteMany("public", stale.map((object) => object.key));
    return true;
  } catch (error) {
    console.warn("[objectStorage/prune] 古いファイルの掃除に失敗しました:", error);
    return false;
  }
}
