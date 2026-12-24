import "server-only";
import { NextResponse } from "next/server";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { readImageForm } from "@/lib/http/imageForm";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { requireVendorContext, type VendorContext } from "./shopContext.server";
import type { ShopPermission } from "./shopPermissions";

export type GuardedVendorImageWrite = { ok: true; auth: VendorContext } | { ok: false; response: NextResponse };

/**
 * 出店者本人の写真の保存（店舗写真・商品写真・連絡の添付画像の API）で、本文を読む前に確かめること:
 * 同じオリジン・ログイン・店舗の権限（既定は store_edit）・回数（ログイン中の人ごと）
 */
export async function guardVendorImageWrite(
  request: Request,
  rateLimit: { bucket: string; limit: number; windowMs: number },
  permission: ShopPermission = "store_edit",
): Promise<GuardedVendorImageWrite> {
  const origin = requireSameOrigin(request);
  if (!origin.ok) return { ok: false, response: origin.response };
  const auth = await requireVendorContext({ permission });
  if (!auth.ok) return { ok: false, response: auth.response };
  const limited = await enforceRateLimit(request, { ...rateLimit, identity: auth.user.id });
  if (limited) return { ok: false, response: limited };
  return { ok: true, auth };
}


/**
 * guardVendorImageWrite のあと、写真の本文（multipart）を読み、本文の vendorId がログイン中の店舗と同じかを確かめる
 * （別の店舗の画面を開いたままの保存を断る）
 */
export async function readVendorImageForm(
  request: Request,
  guard: (request: Request) => Promise<GuardedVendorImageWrite>,
  maxBytes: number,
): Promise<{ ok: true; auth: VendorContext; form: FormData } | { ok: false; response: NextResponse }> {
  const guarded = await guard(request);
  if (!guarded.ok) return guarded;
  const read = await readImageForm(request, maxBytes);
  if (!read.ok) return read;
  if (read.form.get("vendorId") !== guarded.auth.vendorId) return { ok: false, response: otherVendorShop() };
  return { ok: true, auth: guarded.auth, form: read.form };
}

/** 本文の vendorId がログイン中の店舗と違うときの答え */
export function otherVendorShop(): NextResponse {
  return NextResponse.json({ error: "この店舗の写真は変更できません" }, { status: 403, headers: privateNoStoreHeaders() });
}
