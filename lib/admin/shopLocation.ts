/**
 * 店舗と出店位置（マーカー）の紐づけの検証（PUT /api/admin/shops/[id]/location）。
 *
 * 店は、紐づけ先の出店位置（マーカー）の id だけを持つ。位置（座標）と番号は、マーカー（market_locations）が持つ。
 * 紐づけを外すときは markerId を null にする。
 */

/** 高知市中心部（日曜市の道の周り）。この外の座標は取り違えとして断る（出店位置の登録・集計で使う） */
export const FIELD_BOUNDS = { minLat: 33.54, maxLat: 33.58, minLng: 133.52, maxLng: 133.56 } as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ShopMarkerLinkResult = { ok: true; value: { markerId: string | null } } | { ok: false; error: string };

export function parseShopMarkerLink(body: unknown): ShopMarkerLinkResult {
  if (typeof body !== "object" || body === null) return { ok: false, error: "リクエストの形が正しくありません" };
  // markerId の欄が無いのは、古い画面からの保存。紐づけを外したと読まれないよう、断る
  if (!("markerId" in body)) return { ok: false, error: "紐づけの指定（markerId）がありません。画面を開き直してください" };
  const { markerId } = body as Record<string, unknown>;
  if (markerId === null || markerId === "") return { ok: true, value: { markerId: null } };
  if (typeof markerId !== "string" || !UUID_PATTERN.test(markerId)) {
    return { ok: false, error: "出店位置（マーカー）が正しくありません" };
  }
  return { ok: true, value: { markerId } };
}
