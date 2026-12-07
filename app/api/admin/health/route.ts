import { NextResponse } from "next/server";
import { authorizeAdmin, createAdminServiceClientOrNull } from "@/lib/auth/requireAdminApi";
import {
  checkEnvPresence,
  checkShopDataFreshness,
  checkSupabase,
  summarizeEnv,
  worstStatus,
} from "@/lib/observability/healthChecks";
import { noStoreHeaders } from "@/lib/http/cacheHeaders";
import { getRecentEvents } from "@/lib/observability/log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 管理者だけが見られる詳細ヘルスチェック（公開の /api/health は ok/degraded だけ）。
 *
 * - 環境変数は「設定されているか」だけ（値は出さない）
 * - Supabase への接続と所要時間、店舗データの最終更新
 * - このインスタンスで最近あった警告・エラー（lib/observability/log.ts）。
 *   正本は Vercel のログで、`event` 名（例: map.shop_data_fallback）で検索できる。
 */
export async function GET() {
  // requireAdminApi() は service role が無いと例外になる。ここは「無い」ことを報告する側なので、
  // 管理者の確認だけ行い、client は無ければ null のまま渡す（Supabase: fail として返る）
  const { user } = await authorizeAdmin();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const client = createAdminServiceClientOrNull();
  const env = checkEnvPresence();
  const [supabase, shopData] = await Promise.all([
    checkSupabase(client),
    checkShopDataFreshness(client),
  ]);

  return NextResponse.json(
    {
      status: worstStatus([summarizeEnv(env), supabase.status, shopData.status]),
      checkedAt: new Date().toISOString(),
      build: {
        environment: process.env.VERCEL_ENV ?? "local",
        region: process.env.VERCEL_REGION ?? null,
        commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
      },
      env,
      dependencies: [supabase],
      freshness: [shopData],
      events: getRecentEvents(),
    },
    { headers: noStoreHeaders() }
  );
}
