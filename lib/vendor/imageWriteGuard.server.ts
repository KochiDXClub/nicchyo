import "server-only";
import type { NextResponse } from "next/server";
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

