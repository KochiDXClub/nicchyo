import { createPostImage } from "@/lib/image/clientCompression";
import type {
  VendorInquiryCategory,
  VendorInquiryTopic,
  VendorInquiryUrgency,
  VendorInquiryReplySenderRole,
} from "@/lib/vendorInquiries/constants";

export type VendorInquiry = {
  id: string;
  vendor_id: string | null;
  topic: VendorInquiryTopic;
  category: VendorInquiryCategory;
  urgency: VendorInquiryUrgency;
  body: string;
  image_url: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export type VendorInquiryReply = {
  id: string;
  inquiry_id: string;
  sender_role: VendorInquiryReplySenderRole;
  sender_id: string | null;
  body: string;
  created_at: string;
};

/** APIが返したHTTPステータスを持つエラー。401のときにログインへの導線を出すために使う */
export class VendorInquiryRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "VendorInquiryRequestError";
    this.status = status;
  }
}

/** ログインの有効期限が切れている（401）か。ログインへの導線を出すかの判断に使う */
export function needsLogin(error: unknown): boolean {
  return error instanceof VendorInquiryRequestError && error.status === 401;
}

/**
 * ステータスごとの日本語の文言。
 * API は 401 で "Unauthorized"、404 で "Not found"、429 で "Too Many Requests" と
 * 英語を返すため（requireVendorContext / rateLimit）、そのまま画面に出さない。
 */
const STATUS_MESSAGES: Record<number, string> = {
  401: "ログインの有効期限が切れたようです。もう一度ログインしてください。",
  403: "この操作をする権限がありません。",
  404: "この連絡は見つかりませんでした。",
  429: "送信が続いています。しばらく待ってからもう一度お試しください。",
  500: "うまく処理できませんでした。しばらくしてからお試しください。",
  503: "一時的に読み込めませんでした。もう一度お試しください。",
};

/** ASCII以外の文字を含むか。APIが日本語の文言を返している場合は、そちらの方が具体的なので尊重する */
function hasJapanese(text: string): boolean {
  return /[^\x00-\x7F]/.test(text);
}

async function readError(res: Response, fallback: string): Promise<VendorInquiryRequestError> {
  const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  const message = (() => {
    // レート制限は message に日本語の説明（待ち時間の案内）を入れているので優先する
    if (res.status === 429) return data?.message ?? STATUS_MESSAGES[429];
    // 400のバリデーション（zod）や403は日本語の error を返すので、それを活かす
    if (data?.error && hasJapanese(data.error)) return data.error;
    return STATUS_MESSAGES[res.status] ?? fallback;
  })();
  return new VendorInquiryRequestError(message, res.status);
}

export async function fetchMyInquiries(): Promise<VendorInquiry[]> {
  const res = await fetch("/api/vendor/inquiries");
  if (!res.ok) throw await readError(res, "連絡の一覧を取得できませんでした");
  const data = (await res.json()) as { inquiries: VendorInquiry[] };
  return data.inquiries ?? [];
}

export async function fetchInquiryDetail(
  id: string
): Promise<{ inquiry: VendorInquiry; replies: VendorInquiryReply[] }> {
  const res = await fetch(`/api/vendor/inquiries/${id}`);
  if (!res.ok) throw await readError(res, "連絡の内容を取得できませんでした");
  const data = (await res.json()) as { inquiry: VendorInquiry; replies: VendorInquiryReply[] };
  return { inquiry: data.inquiry, replies: data.replies ?? [] };
}

/**
 * 添付画像を非公開の置き場へ上げ、DB保存用の参照を返す。
 * 公開の近況投稿と保存先を分離する。表示時に認可済みAPIが短期署名URLへ変換する。
 *
 * 保存はサーバー（/api/vendor/inquiry-image）が行い、そこで中身を確かめて WebP にし直す
 * （R2 が使えるときは R2 の非公開バケット、使えなければ Supabase の vendor-inquiry-images）。
 * 送る前に近況投稿と同じく createPostImage で縮小する。スマホの原寸写真（3MB〜10MB）は
 * 本文の上限を超えるため、ここで容量をそろえる。
 * path と url はどちらも同じ参照（removeInquiryImage と createInquiry にそのまま渡す）。
 */
export async function uploadInquiryImage(
  vendorId: string,
  file: File
): Promise<{ path: string; url: string }> {
  const blob = await createPostImage(file);
  const form = new FormData();
  form.append("vendorId", vendorId);
  form.append("photo", blob, "inquiry");
  const res = await fetch("/api/vendor/inquiry-image", { method: "POST", body: form });
  if (!res.ok) throw await readError(res, "画像をアップロードできませんでした");
  const data = (await res.json()) as { reference?: string };
  if (!data.reference) throw new Error("画像をアップロードできませんでした");
  return { path: data.reference, url: data.reference };
}

/**
 * 連絡に使わなくなった添付画像を消す。
 * 送信に失敗したあとに画像を差し替え・取り消ししたときに呼び、置き場に残らないようにする。
 * 消せなくても送信の妨げにはしないので、失敗は警告だけにとどめる
 */
export async function removeInquiryImage(vendorId: string, reference: string): Promise<void> {
  try {
    const res = await fetch("/api/vendor/inquiry-image", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vendorId, reference }),
    });
    if (!res.ok) console.warn("[removeInquiryImage] 画像を削除できませんでした:", res.status);
  } catch {
    console.warn("[removeInquiryImage] 画像を削除できませんでした");
  }
}

export async function createInquiry(input: {
  topic: VendorInquiryTopic;
  category: VendorInquiryCategory;
  urgency: VendorInquiryUrgency;
  body: string;
  imageUrl?: string;
}): Promise<VendorInquiry> {
  const res = await fetch("/api/vendor/inquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: input.topic,
      category: input.category,
      urgency: input.urgency,
      body: input.body,
      ...(input.imageUrl ? { image_url: input.imageUrl } : {}),
    }),
  });
  if (!res.ok) throw await readError(res, "送信できませんでした");
  const data = (await res.json()) as { inquiry: VendorInquiry };
  return data.inquiry;
}

export async function replyToInquiry(id: string, body: string): Promise<VendorInquiryReply> {
  const res = await fetch(`/api/vendor/inquiries/${id}/replies`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) throw await readError(res, "返信できませんでした");
  const data = (await res.json()) as { reply: VendorInquiryReply };
  return data.reply;
}
