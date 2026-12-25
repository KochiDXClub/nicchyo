import { imageUploadInfo, resizeImageToBlob } from "@/lib/image/clientCompression";

/** 画面に出す写真は小さい。大きな写真を選ばれても、ここで縮めてから上げる */
export const AVATAR_IMAGE_CONFIG = { maxDimension: 256, quality: 0.85, mimeType: "image/webp" } as const;
/** 選べる写真の大きさ（縮める前）。スマホの写真でも収まる大きさ */
export const AVATAR_PICK_MAX_BYTES = 10 * 1024 * 1024;

const ENDPOINT = "/api/account/avatar";

/**
 * プロフィール写真を上げ、公開 URL と、あとで片付けるときの目印（path。中身は URL）を返す。
 * 置き場所（R2 か Supabase Storage か）はサーバー（app/api/account/avatar）が決める。毎回 URL が変わるので、
 * ブラウザや CDN が前の写真を出し続けることがない。
 *
 * ここでは前の写真を消さない。プロフィールに新しい URL を保存できてから keepOnlyAvatar で消す
 * （保存に失敗したときは、前の URL がまだ指している写真を残し、上げた新しい写真のほうを discardAvatar で消す）。
 */
export async function uploadAccountAvatar(_userId: string, file: File): Promise<{ url: string; path: string }> {
  const blob = await resizeImageToBlob(file, AVATAR_IMAGE_CONFIG);
  const form = new FormData();
  form.append("photo", blob, `avatar.${imageUploadInfo(blob).ext}`);
  const response = await fetch(ENDPOINT, { method: "POST", body: form, credentials: "same-origin" });
  const body = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!response.ok || !body?.url) throw new Error(body?.error ?? "写真を上げられませんでした");
  return { url: body.url, path: body.url };
}

/**
 * 本人の写真のうち、今のプロフィールが指していないものを消す（サーバーがプロフィールを読んで決める）。
 * 失敗しても投げない（容量が少し残るだけ）
 */
async function removeUnusedAvatars(): Promise<void> {
  try {
    await fetch(ENDPOINT, { method: "DELETE", credentials: "same-origin" });
  } catch {
    // 容量が少し残るだけ
  }
}

/** プロフィールを新しい写真に保存できたあとに、前の写真を消す。失敗しても投げない */
export async function keepOnlyAvatar(_userId: string, _keepPath?: string): Promise<void> {
  await removeUnusedAvatars();
}

/** 上げた写真を消す（プロフィールに保存できなかったとき。プロフィールが指している前の写真は残る）。失敗しても投げない */
export async function discardAvatar(_path: string): Promise<void> {
  await removeUnusedAvatars();
}

/** 写真をすべて消す（URL を空にする更新は、呼び出し側（updateProfile）で先に行う） */
export async function deleteAccountAvatars(_userId: string): Promise<void> {
  await removeUnusedAvatars();
}
