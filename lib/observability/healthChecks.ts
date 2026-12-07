/**
 * 管理者向けの詳細ヘルスチェック。公開の /api/health は ok/degraded の2値だけにして、
 * 「何が足りないか」はここ（管理者だけが読める /api/admin/health）に出す。
 *
 * 環境変数は「設定されているか」だけを返す。値・長さ・先頭の文字は一切出さない。
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type CheckStatus = "ok" | "warn" | "fail";

export type EnvCheck = {
  name: string;
  present: boolean;
  /** critical: 無いとサイトの主要機能が止まる。recommended: 無いと一部機能・保護が弱くなる */
  importance: "critical" | "recommended";
  purpose: string;
};

export type DependencyCheck = {
  name: string;
  status: CheckStatus;
  latencyMs?: number;
  detail?: string;
};

export type FreshnessCheck = {
  name: string;
  status: CheckStatus;
  /** 最後の更新（ISO）。取れなければ null */
  lastUpdatedAt: string | null;
  ageHours: number | null;
  detail?: string;
};

const ENV_DEFINITIONS: Omit<EnvCheck, "present">[] = [
  { name: "NEXT_PUBLIC_SUPABASE_URL", importance: "critical", purpose: "Supabase 接続先" },
  { name: "SUPABASE_SERVICE_ROLE_KEY", importance: "critical", purpose: "管理API・公開予定の読み取り" },
  { name: "UPSTASH_REDIS_REST_URL", importance: "critical", purpose: "レート制限（本番は分散環境が前提）" },
  { name: "UPSTASH_REDIS_REST_TOKEN", importance: "critical", purpose: "レート制限（本番は分散環境が前提）" },
  { name: "OPENAI_API_KEY", importance: "recommended", purpose: "AI案内「にちよさん」" },
  { name: "CRON_SECRET", importance: "recommended", purpose: "定期実行ジョブの認証" },
  { name: "RESEND_API_KEY", importance: "recommended", purpose: "通知メール" },
  { name: "LINE_CHANNEL_SECRET", importance: "recommended", purpose: "LINE 連携の署名検証" },
];

/** 公開キーは両方の名前のどちらかで良い（互換用の名前がある） */
function supabasePublicKeyPresent(env: NodeJS.ProcessEnv): boolean {
  return Boolean(
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function checkEnvPresence(env: NodeJS.ProcessEnv = process.env): EnvCheck[] {
  return [
    ...ENV_DEFINITIONS.map((definition) => ({ ...definition, present: Boolean(env[definition.name]) })),
    {
      name: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY|NEXT_PUBLIC_SUPABASE_ANON_KEY",
      importance: "critical",
      purpose: "Supabase の公開キー（どちらか一方）",
      present: supabasePublicKeyPresent(env),
    },
  ];
}

export function summarizeEnv(checks: EnvCheck[]): CheckStatus {
  if (checks.some((check) => check.importance === "critical" && !check.present)) return "fail";
  if (checks.some((check) => !check.present)) return "warn";
  return "ok";
}

const PING_TIMEOUT_MS = 3000;

/** Supabase に軽い問い合わせ（件数だけ・行は取らない）を1回投げて、つながるかと所要時間を見る */
export async function checkSupabase(
  client: Pick<SupabaseClient, "from"> | null,
  now: () => number = Date.now
): Promise<DependencyCheck> {
  if (!client) return { name: "supabase", status: "fail", detail: "service role の環境変数が未設定" };
  const startedAt = now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      client.from("vendors").select("id", { count: "exact", head: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), PING_TIMEOUT_MS);
      }),
    ]);
    const latencyMs = now() - startedAt;
    if (result.error) {
      return { name: "supabase", status: "fail", latencyMs, detail: result.error.message.slice(0, 200) };
    }
    return { name: "supabase", status: latencyMs > 1500 ? "warn" : "ok", latencyMs };
  } catch (error) {
    return {
      name: "supabase",
      status: "fail",
      latencyMs: now() - startedAt,
      detail: error instanceof Error ? error.message.slice(0, 200) : "unknown",
    };
  } finally {
    clearTimeout(timer);
  }
}

const STALE_WARN_HOURS = 24 * 14;

/** 店舗データがどれだけ新しいか。vendors の updated_at が最大のものを見る */
export async function checkShopDataFreshness(
  client: Pick<SupabaseClient, "from"> | null,
  now: Date = new Date()
): Promise<FreshnessCheck> {
  const name = "shop-data";
  if (!client) return { name, status: "fail", lastUpdatedAt: null, ageHours: null, detail: "未設定" };
  try {
    const { data, error } = await client
      .from("vendors")
      .select("updated_at")
      .order("updated_at", { ascending: false })
      .limit(1);
    if (error) {
      return { name, status: "fail", lastUpdatedAt: null, ageHours: null, detail: error.message.slice(0, 200) };
    }
    const last = (data as { updated_at: string | null }[] | null)?.[0]?.updated_at ?? null;
    if (!last) return { name, status: "warn", lastUpdatedAt: null, ageHours: null, detail: "店舗データがありません" };
    const ageHours = Math.max(0, Math.round((now.getTime() - Date.parse(last)) / 36e5));
    return {
      name,
      status: ageHours > STALE_WARN_HOURS ? "warn" : "ok",
      lastUpdatedAt: last,
      ageHours,
    };
  } catch (error) {
    return {
      name,
      status: "fail",
      lastUpdatedAt: null,
      ageHours: null,
      detail: error instanceof Error ? error.message.slice(0, 200) : "unknown",
    };
  }
}

export function worstStatus(statuses: CheckStatus[]): CheckStatus {
  if (statuses.includes("fail")) return "fail";
  if (statuses.includes("warn")) return "warn";
  return "ok";
}
