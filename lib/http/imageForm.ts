import { NextResponse } from "next/server";
import { privateNoStoreHeaders } from "./cacheHeaders";

/**
 * 写真の本文（multipart）を読む。読む前に大きさを確かめる。長さの分からない本文は、読み切るまで大きさが分からないので受けない。
 * 出店者・ログインした人の誰もが呼べるルートで使うので厳しくしている（ブラウザの fetch は FormData に長さを付ける）
 */
export async function readImageForm(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; form: FormData } | { ok: false; response: NextResponse }> {
  const headers = privateNoStoreHeaders();
  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) {
    return { ok: false, response: NextResponse.json({ error: "写真の大きさが分かりません" }, { status: 411, headers }) };
  }
  if (declared > maxBytes) {
    return { ok: false, response: NextResponse.json({ error: "写真が大きすぎます" }, { status: 413, headers }) };
  }
  try {
    return { ok: true, form: await request.formData() };
  } catch {
    return { ok: false, response: NextResponse.json({ error: "リクエストの形が正しくありません" }, { status: 400, headers }) };
  }
}
