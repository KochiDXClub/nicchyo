import { NextResponse } from "next/server";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { readEffectiveWebVitalsSampleRate } from "@/lib/observability/webVitalsSampling.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/analytics/web-vitals/sampling → { rate }
 *
 * 表示速度の計測の割合（0〜1）。0 なら来訪者の端末は何も計測・送信しない。
 * 来訪者データ取得がオフのときも 0 を返す。
 */
export async function GET() {
  const rate = await readEffectiveWebVitalsSampleRate();
  return NextResponse.json({ rate }, { headers: privateNoStoreHeaders() });
}
