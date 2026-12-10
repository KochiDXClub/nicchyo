// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const enforceRateLimit = vi.fn();
const insert = vi.fn();
const createAdminClient = vi.fn();
const readEffectiveRate = vi.fn();
let visitorCookie: string | undefined;
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: (...a: unknown[]) => enforceRateLimit(...a) }));
vi.mock("@/lib/supabase/adminClient", () => ({ createAdminClient: () => createAdminClient() }));
vi.mock("@/lib/observability/webVitalsSampling.server", () => ({
  readEffectiveWebVitalsSampleRate: () => readEffectiveRate(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "nicchyo_visitor_id" && visitorCookie ? { value: visitorCookie } : undefined) }),
}));

const SAMPLED_VISITOR = "3f2c9a10-7d1e-4b8a-9c55-0123456789ab";

import { POST } from "./route";

function req(body: string, origin = "https://nicchyo.jp") {
  return new Request("https://nicchyo.jp/api/analytics/web-vitals", {
    method: "POST",
    headers: { origin },
    body,
  });
}

beforeEach(() => {
  enforceRateLimit.mockReset().mockResolvedValue(null);
  insert.mockReset().mockResolvedValue({ error: null });
  createAdminClient.mockReset().mockReturnValue({ from: () => ({ insert }) });
  readEffectiveRate.mockReset().mockResolvedValue(1);
  visitorCookie = SAMPLED_VISITOR;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("POST /api/analytics/web-vitals", () => {
  it("範囲内の値を 1 行にして 204 で返す", async () => {
    const res = await POST(req(JSON.stringify({ path: "/map", values: { LCP: 1800, CLS: 0.04 } })));
    expect(res.status).toBe(204);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0][0]).toMatchObject({ path: "/map", lcp_ms: 1800, cls: 0.04, inp_ms: null, fcp_ms: null, sample_rate: 1 });
  });

  it("割合が 0（または来訪者データ取得オフ）なら保存しない", async () => {
    readEffectiveRate.mockResolvedValue(0);
    const res = await POST(req(JSON.stringify({ path: "/map", values: { LCP: 1800 } })));
    expect(res.status).toBe(204);
    expect(insert).not.toHaveBeenCalled();
  });

  it("抽出の対象でない来訪者は保存しない（来訪者 ID がなくても同じ）", async () => {
    readEffectiveRate.mockResolvedValue(0.0000001);
    const res = await POST(req(JSON.stringify({ path: "/map", values: { LCP: 1800 } })));
    expect(res.status).toBe(204);
    expect(insert).not.toHaveBeenCalled();
    visitorCookie = undefined;
    await POST(req(JSON.stringify({ path: "/map", values: { LCP: 1800 } })));
    expect(insert).not.toHaveBeenCalled();
  });

  it("別オリジンの送信は 403 で止める", async () => {
    const res = await POST(req(JSON.stringify({ path: "/map", values: { LCP: 1800 } }), "https://evil.example"));
    expect(res.status).toBe(403);
    expect(insert).not.toHaveBeenCalled();
  });

  it("形が違う本文は 400", async () => {
    const res = await POST(req("not json"));
    expect(res.status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });

  it("本文が大きすぎるときは 413", async () => {
    const res = await POST(req(JSON.stringify({ path: "/map", values: { LCP: 1 }, pad: "x".repeat(3000) })));
    expect(res.status).toBe(413);
  });

  it("トークン入りのパスは記録しない（400）", async () => {
    const res = await POST(req(JSON.stringify({ path: "/claim/secret", values: { LCP: 1 } })));
    expect(res.status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });

  it("保存に失敗しても来訪者には 204 のまま", async () => {
    insert.mockResolvedValue({ error: { message: "boom" } });
    const res = await POST(req(JSON.stringify({ path: "/map", values: { LCP: 1800 } })));
    expect(res.status).toBe(204);
  });
});
