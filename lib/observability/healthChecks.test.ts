// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  checkEnvPresence,
  checkShopDataFreshness,
  checkSupabase,
  summarizeEnv,
  worstStatus,
} from "./healthChecks";

const FULL_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://secret.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "svc-secret",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-secret",
  UPSTASH_REDIS_REST_URL: "https://redis.secret",
  UPSTASH_REDIS_REST_TOKEN: "tok-secret",
  OPENAI_API_KEY: "sk-secret",
  CRON_SECRET: "cron-secret",
  RESEND_API_KEY: "re-secret",
  LINE_CHANNEL_SECRET: "line-secret",
} as unknown as NodeJS.ProcessEnv;

describe("checkEnvPresence", () => {
  it("設定の有無だけを返し、値は出力に含まれない", () => {
    const checks = checkEnvPresence(FULL_ENV);
    const json = JSON.stringify(checks);
    for (const value of Object.values(FULL_ENV)) expect(json).not.toContain(String(value));
    expect(checks.every((c) => c.present)).toBe(true);
    expect(summarizeEnv(checks)).toBe("ok");
  });

  it("必須が欠ければ fail、推奨だけ欠ければ warn", () => {
    const noUpstash = { ...FULL_ENV } as Record<string, string | undefined>;
    delete noUpstash.UPSTASH_REDIS_REST_TOKEN;
    expect(summarizeEnv(checkEnvPresence(noUpstash as NodeJS.ProcessEnv))).toBe("fail");

    const noOpenai = { ...FULL_ENV } as Record<string, string | undefined>;
    delete noOpenai.OPENAI_API_KEY;
    expect(summarizeEnv(checkEnvPresence(noOpenai as NodeJS.ProcessEnv))).toBe("warn");
  });

  it("公開キーは PUBLISHABLE か ANON のどちらかで良い", () => {
    const env = { ...FULL_ENV } as Record<string, string | undefined>;
    delete env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY = "x";
    expect(summarizeEnv(checkEnvPresence(env as NodeJS.ProcessEnv))).toBe("ok");
  });
});

function clientReturning(result: unknown) {
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.order = () => chain;
  chain.limit = () => Promise.resolve(result);
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return { from: () => chain } as never;
}

describe("checkSupabase", () => {
  it("client が無ければ fail", async () => {
    expect((await checkSupabase(null)).status).toBe("fail");
  });
  it("成功すれば ok と所要時間", async () => {
    const r = await checkSupabase(clientReturning({ error: null, count: 3 }));
    expect(r.status).toBe("ok");
    expect(typeof r.latencyMs).toBe("number");
  });
  it("エラーなら fail", async () => {
    const r = await checkSupabase(clientReturning({ error: { message: "nope" } }));
    expect(r).toMatchObject({ status: "fail", detail: "nope" });
  });
});

describe("checkShopDataFreshness", () => {
  const now = new Date("2026-12-07T00:00:00Z");
  it("最近の更新は ok", async () => {
    const r = await checkShopDataFreshness(
      clientReturning({ data: [{ updated_at: "2026-12-06T00:00:00Z" }], error: null }),
      now
    );
    expect(r).toMatchObject({ status: "ok", ageHours: 24 });
  });
  it("14日より古ければ warn", async () => {
    const r = await checkShopDataFreshness(
      clientReturning({ data: [{ updated_at: "2026-11-01T00:00:00Z" }], error: null }),
      now
    );
    expect(r.status).toBe("warn");
  });
  it("データが空なら warn", async () => {
    const r = await checkShopDataFreshness(clientReturning({ data: [], error: null }), now);
    expect(r.status).toBe("warn");
  });
});

describe("worstStatus", () => {
  it("最も悪いものを返す", () => {
    expect(worstStatus(["ok", "warn"])).toBe("warn");
    expect(worstStatus(["ok", "fail", "warn"])).toBe("fail");
    expect(worstStatus(["ok"])).toBe("ok");
  });
});
