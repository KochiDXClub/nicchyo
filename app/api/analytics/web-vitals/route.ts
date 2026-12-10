import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { parseWebVitalsReport } from "@/lib/observability/webVitals";
import { logEvent } from "@/lib/observability/log";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { todayJstString } from "@/lib/time/jstDate";
import {
  isValidVisitorKey,
  isVisitorSampled,
  WEB_VITALS_VISITOR_COOKIE,
} from "@/lib/observability/webVitalsSampling";
import { readEffectiveWebVitalsSampleRate } from "@/lib/observability/webVitalsSampling.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 1 回の送信（1 ページ表示ぶん）の上限。5 指標だけなので小さくてよい
const MAX_BODY_CHARS = 2 * 1024;

/**
 * POST /api/analytics/web-vitals  { path, values: { LCP?, INP?, FCP?, TTFB?, CLS? } }
 *
 * 来訪者のページ表示速度を web_vitals_samples に 1 行で保存する。
 * 対象は抽出（サンプリング）で選ばれた来訪者だけ（webVitalsSampling）。割合 0・来訪者データ取得オフ・
 * 対象外の来訪者は保存せず 204 で返す。保存する行には使った割合（sample_rate）を入れる。
 * 認証は不要。報告のために来訪者の操作を止めないよう、記録しない場合も 204 で返す
 * （不正な形だけ 400、大きすぎる本文だけ 413）。
 * 集計と表示は /admin/web-vitals（web_vitals_summary / web_vitals_by_path）。
 */
export async function POST(request: Request) {
  const originCheck = requireSameOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const rateLimited = await enforceRateLimit(request, {
    bucket: "analytics-web-vitals",
    limit: 60,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_CHARS) {
    return NextResponse.json({ error: "Too large" }, { status: 413 });
  }
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_CHARS) return NextResponse.json({ error: "Too large" }, { status: 413 });

  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // 下の検証で 400 にする
  }
  const report = parseWebVitalsReport(body);
  if (!report) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  // 範囲外の値だけだった報告は記録せず、来訪者には成功として返す
  if (Object.keys(report.values).length === 0) return new NextResponse(null, { status: 204 });

  // 抽出: 割合 0 や来訪者データ取得オフなら保存しない。対象かどうかは cookie の来訪者 ID で決める
  const rate = await readEffectiveWebVitalsSampleRate();
  if (rate <= 0) return new NextResponse(null, { status: 204 });
  const visitorKey = (await cookies()).get(WEB_VITALS_VISITOR_COOKIE)?.value ?? "";
  if (!isValidVisitorKey(visitorKey) || !isVisitorSampled(visitorKey, rate)) {
    return new NextResponse(null, { status: 204 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const row: Record<string, string | number | null> = {
    measured_on: todayJstString(),
    path: report.path,
    lcp_ms: report.values.LCP ?? null,
    inp_ms: report.values.INP ?? null,
    fcp_ms: report.values.FCP ?? null,
    ttfb_ms: report.values.TTFB ?? null,
    cls: report.values.CLS ?? null,
    sample_rate: rate,
  };
  const { error } = await admin.from("web_vitals_samples").insert(row as never);
  if (error) {
    logEvent("warn", "web_vitals.insert_failed", { message: error.message, path: report.path });
  }
  return new NextResponse(null, { status: 204 });
}
