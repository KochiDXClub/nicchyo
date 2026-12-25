/** DBには公開URLや署名を保存せず、非公開バケット内の参照だけを保存する。 */
export const INQUIRY_IMAGE_BUCKET = "vendor-inquiry-images";
const PREFIX = "inquiry-image:";
/** R2 の非公開バケット（private-media）に置いた写真の参照。キーは privateMediaKeys.inquiryImage */
const R2_PREFIX = "private-media:";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH = new RegExp(`^${UUID}\\/inquiries\\/[a-zA-Z0-9_-]+\\.(webp|png|jpe?g)$`, "i");
const R2_KEY = new RegExp(`^inquiries\\/(${UUID})\\/${UUID}\\.webp$`, "i");

/** 置き場所ごとの参照。supabase は Supabase Storage の vendor-inquiry-images、r2 は R2 の非公開バケット */
export type InquiryImageLocation = { store: "supabase"; path: string } | { store: "r2"; key: string };

export function inquiryImageReference(path: string): string {
  if (!PATH.test(path)) throw new Error("Invalid inquiry image path");
  return PREFIX + path;
}

export function inquiryR2ImageReference(key: string): string {
  if (!R2_KEY.test(key)) throw new Error("Invalid inquiry image key");
  return R2_PREFIX + key;
}

export function inquiryImagePath(value: string | null | undefined, vendorId?: string | null): string | null {
  if (!value?.startsWith(PREFIX)) return null;
  const path = value.slice(PREFIX.length);
  if (!PATH.test(path) || (vendorId !== undefined && path.split("/")[0] !== vendorId)) return null;
  return path;
}

/**
 * DB の参照を読み、どこに置いた写真かを返す。形が違う・別の店舗の写真なら null。
 * vendorId を渡すと、その店舗の写真のときだけ返す（省くと店舗は確かめない）
 */
export function inquiryImageLocation(
  value: string | null | undefined,
  vendorId?: string | null,
): InquiryImageLocation | null {
  if (value?.startsWith(R2_PREFIX)) {
    const key = value.slice(R2_PREFIX.length);
    const owner = R2_KEY.exec(key)?.[1];
    if (!owner || (vendorId !== undefined && owner !== vendorId)) return null;
    return { store: "r2", key };
  }
  const path = inquiryImagePath(value, vendorId);
  return path ? { store: "supabase", path } : null;
}
