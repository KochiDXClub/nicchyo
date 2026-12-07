/**
 * 管理者向けの詳細ヘルスの組み立て。API（/api/admin/health）と管理画面（/admin/status）が
 * 同じ中身を見せるよう、ここ1箇所で作る。呼ぶ側が管理者の確認を済ませていること。
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  checkEnvPresence,
  checkShopDataFreshness,
  checkSupabase,
  summarizeEnv,
  worstStatus,
  type CheckStatus,
  type DependencyCheck,
  type EnvCheck,
  type FreshnessCheck,
} from "./healthChecks";
import { getRecentEvents, type RecentEventsSummary } from "./log";

export type HealthReport = {
  status: CheckStatus;
  checkedAt: string;
  build: { environment: string; region: string | null; commit: string | null };
  env: EnvCheck[];
  dependencies: DependencyCheck[];
  freshness: FreshnessCheck[];
  events: RecentEventsSummary;
};

export async function collectHealthReport(
  client: Pick<SupabaseClient, "from"> | null
): Promise<HealthReport> {
  const env = checkEnvPresence();
  const [supabase, shopData] = await Promise.all([
    checkSupabase(client),
    checkShopDataFreshness(client),
  ]);

  return {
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
  };
}
