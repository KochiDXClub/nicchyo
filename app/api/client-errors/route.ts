import { NextResponse } from "next/server";
import { parseClientError } from "@/lib/observability/clientError";
import { recordClientError } from "@/lib/observability/clientErrorStore";
import { logEvent } from "@/lib/observability/log";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { isAnalyticsCollectionEnabled } from "@/lib/analytics/collectionSettings.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 1 件あたりの本文の上限。エラー報告は短い（スタック先頭の数行と直前の操作まで）
const MAX_BODY_BYTES = 8 * 1024;

/**
 * 本文を読みながらバイト数を数え、上限を超えた時点で読むのをやめる（全体を先にバッファしない）。
 * 上限超過は null。
 */
async function readBodyWithLimit(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * POST /api/client-errors  { kind, message, source?, line?, column?, path? }
 *
 * 来訪者のブラウザで起きた JS エラーの入口。
 * - 構造化ログ（event: client.error）に1行出す（Vercel のログ、/admin/status の直近）
 * - client_error_groups に「日 × 同じエラー」で件数と最新の見本を保存する（lib/observability/clientErrorStore.ts）
 * IP・端末 ID は残さない。保存に失敗しても来訪者には影響させず、成功は 204
 * （不正な形・上限超過のときだけ 4xx）。
 */
export async function POST(request: Request) {
  const originCheck = requireSameOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  // 取得停止中は本文を読まず、記録もしない（報告は常に 204 のまま）
  if (!(await isAnalyticsCollectionEnabled("clientErrors"))) return new NextResponse(null, { status: 204 });

  const rateLimited = await enforceRateLimit(request, {
    bucket: "client-errors",
    limit: 30,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  let text: string | null;
  try {
    text = await readBodyWithLimit(request, MAX_BODY_BYTES);
  } catch {
    text = "";
  }
  if (text === null) return NextResponse.json({ error: "Too large" }, { status: 413 });

  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // 下の検証で 400 にする
  }
  const report = parseClientError(body);
  if (!report) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  logEvent("warn", "client.error", {
    kind: report.kind,
    message: report.message,
    source: report.source,
    line: report.line,
    path: report.path,
  });
  await recordClientError(createAdminClient(), report).catch(() => undefined);
  return new NextResponse(null, { status: 204 });
}
