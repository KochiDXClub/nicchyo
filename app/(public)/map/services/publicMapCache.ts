import { revalidateTag } from "next/cache";

/**
 * 公開の地図データ（道・建物）の共有キャッシュの失効タグ。
 * 管理画面で道・建物・スポットを保存したあとに revalidatePublicMapLayout() を呼ぶ。
 */
export const PUBLIC_MAP_LAYOUT_CACHE_TAG = "public-map-layout";

export function revalidatePublicMapLayout() {
  revalidateTag(PUBLIC_MAP_LAYOUT_CACHE_TAG, { expire: 0 });
}
