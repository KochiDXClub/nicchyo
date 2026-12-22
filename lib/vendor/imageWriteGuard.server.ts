import "server-only";
import { NextResponse } from "next/server";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { requireVendorContext, type VendorContext } from "./shopContext.server";

export type GuardedVendorImageWrite = { ok: true; auth: VendorContext } | { ok: false; response: NextResponse };

/**
 * 出店者本人の写真の保存（店舗写真・商品写真の API）で、本文を読む前に確かめること:
 * 同じオリジン・ログイン・店舗の権限（store_edit）・回数（ログイン中の人ごと）
 */
export async function guardVendorImageWrite(
  request: Request,
  rateLimit: { bucket: string; limit: number; windowMs: number },
): Promise<GuardedVendorImageWrite> {
  const origin = requireSameOrigin(request);
  if (!origin.ok) return { ok: false, response: origin.response };
  const auth = await requireVendorContext({ permission: "store_edit" });
  if (!auth.ok) return { ok: false, response: auth.response };
  const limited = await enforceRateLimit(request, { ...rateLimit, identity: auth.user.id });
  if (limited) return { ok: false, response: limited };
  return { ok: true, auth };
}

/**
 * 写真の本文（multipart）を読む。読む前に大きさを確かめる。長さの分からない本文は、読み切るまで大きさが分からないので受けない。
 * 運営のルートは長さなしを通すが、ここは出店者の誰もが呼べるので厳しくしている（ブラウザの fetch は FormData に長さを付ける）
 */
export async function readVendorImageForm(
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
