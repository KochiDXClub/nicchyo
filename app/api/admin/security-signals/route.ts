import { NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/auth/requireAdminApi";
import { noStoreHeaders } from "@/lib/http/cacheHeaders";
import { getSecuritySignals } from "@/lib/observability/securitySignals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 管理操作の拒否・失敗の回数（監査ログ画面の上の札用）。admin のみ。
 * DB を読まず、インスタンスのメモリの回数を返すだけなので軽い。
 */
export async function GET() {
  const { user } = await authorizeAdmin();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(getSecuritySignals(), { headers: noStoreHeaders() });
}
