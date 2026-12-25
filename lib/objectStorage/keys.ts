/**
 * Cloudflare R2 に置くファイルのキー（パス）を組み立てる。
 *
 * バケットは「誰が見られるか」で分け（公開 = public-media、非公開 = private-media）、
 * 用途と店舗・利用者の区別はキーの先頭で行う。設計は docs/OBJECT_STORAGE.md。
 *
 * 公開側のキーには中身のハッシュ（または UUID）を入れ、同じキーへの上書きはしない。
 * キーが変わらない限り中身も変わらないので、1年キャッシュできる。
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = /^[0-9a-f]{8,64}$/i;
const EXTENSIONS = new Set(["webp", "jpg", "png", "gif"]);

export type ImageExtension = "webp" | "jpg" | "png" | "gif";

function uuid(value: string, label: string): string {
  if (!UUID.test(value)) throw new Error(`${label} must be a UUID`);
  return value.toLowerCase();
}

function version(value: string): string {
  if (!VERSION.test(value)) throw new Error("version must be 8-64 hex characters");
  return value.toLowerCase();
}

function extension(value: string): ImageExtension {
  const ext = value.toLowerCase() === "jpeg" ? "jpg" : value.toLowerCase();
  if (!EXTENSIONS.has(ext)) throw new Error(`unsupported image extension: ${value}`);
  return ext as ImageExtension;
}

/** 公開バケット（public-media）のキー */
export const publicMediaKeys = {
  /** 店舗のメイン写真・サムネイル */
  storeImage: (vendorId: string, kind: "main" | "thumb", ver: string, ext: string) =>
    `shops/${uuid(vendorId, "vendorId")}/store/${kind}-${version(ver)}.${extension(ext)}`,
  /** 商品写真（看板商品を含む） */
  productImage: (vendorId: string, productId: string, ver: string, ext: string) =>
    `shops/${uuid(vendorId, "vendorId")}/products/${uuid(productId, "productId")}-${version(ver)}.${extension(ext)}`,
  /** ログインアカウントのアイコン */
  avatar: (userId: string, ver: string, ext: string) =>
    `avatars/${uuid(userId, "userId")}/${version(ver)}.${extension(ext)}`,
  /** 開催イベントの画像（管理者） */
  eventImage: (year: number, id: string, ext: string) => {
    if (!Number.isInteger(year) || year < 2000 || year > 2999) throw new Error("year is out of range");
    return `events/${year}/${uuid(id, "id")}.${extension(ext)}`;
  },
  /** 店舗ごとのファイルをまとめて消すときの先頭 */
  shopPrefix: (vendorId: string) => `shops/${uuid(vendorId, "vendorId")}/`,
  /** 1つの商品の写真（版違い）をまとめて扱うときの先頭 */
  productPrefix: (vendorId: string, productId: string) =>
    `shops/${uuid(vendorId, "vendorId")}/products/${uuid(productId, "productId")}-`,
  /** 利用者のアイコンをまとめて消すときの先頭 */
  avatarPrefix: (userId: string) => `avatars/${uuid(userId, "userId")}/`,
} as const;

/** 非公開バケット（private-media）のキー */
export const privateMediaKeys = {
  /** 出店者の問い合わせ画像 */
  inquiryImage: (vendorId: string, id: string, ext: string) =>
    `inquiries/${uuid(vendorId, "vendorId")}/${uuid(id, "id")}.${extension(ext)}`,
  /** 近況のアーカイブ写真（Supabase の story-archive-images と同じく拡張子なし） */
  storyImage: (vendorId: string, postId: string) =>
    `stories/${uuid(vendorId, "vendorId")}/${uuid(postId, "postId")}`,
  /** 検査前の一時置き場。バケットのライフサイクルで1日後に消える */
  pending: (id: string) => `pending/${uuid(id, "id")}`,
} as const;
