import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { noStoreHeaders } from "@/lib/http/cacheHeaders";
import { collectHealthReport } from "@/lib/observability/healthReport";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 管理者だけが見られる詳細ヘルスチェック（公開の /api/health は ok/degraded だけ）。
 * 中身は lib/observability/healthReport.ts。画面は /admin/status。
 *
 * - 環境変数は「設定されているか」だけ（値は出さない）
 * - Supabase への接続と所要時間、店舗データの最終更新
 * - このインスタンスで最近あった警告・エラー（lib/observability/log.ts）。
 *   正本は Vercel のログで、`event` 名（例: map.shop_data_cache_bypass）で検索できる。
 */
export async function GET() {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;

  return NextResponse.json(await collectHealthReport(auth.adminClient), { headers: noStoreHeaders() });
}
