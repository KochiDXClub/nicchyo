// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const enforceRateLimit = vi.fn();
const collectionEnabled = vi.fn();
vi.mock("@/lib/analytics/collectionSettings.server", () => ({ isAnalyticsCollectionEnabled: (...a: unknown[]) => collectionEnabled(...a) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: (...a: unknown[]) => enforceRateLimit(...a) }));

const recordClientError = vi.fn();
vi.mock("@/lib/observability/clientErrorStore", () => ({ recordClientError: (...a: unknown[]) => recordClientError(...a) }));
vi.mock("@/lib/supabase/adminClient", () => ({ createAdminClient: () => ({ rpc: vi.fn() }) }));

import { getRecentEvents, resetRecentEventsForTest } from "@/lib/observability/log";
import { POST } from "./route";

function req(body: string, headers: Record<string, string> = {}) {
  return new Request("https://nicchyo.jp/api/client-errors", {
    method: "POST",
    headers: { origin: "https://nicchyo.jp", ...headers },
    body,
  });
}

beforeEach(() => {
  enforceRateLimit.mockReset().mockResolvedValue(null);
  collectionEnabled.mockReset().mockResolvedValue(true);
  recordClientError.mockReset().mockResolvedValue("written");
  resetRecentEventsForTest();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("POST /api/client-errors", () => {
  it("取得停止中は 204 を返すだけで記録しない", async () => {
    collectionEnabled.mockResolvedValue(false);
    const res = await POST(req(JSON.stringify({ kind: "error", message: "boom", path: "/map" })));
    expect(res.status).toBe(204);
    expect(getRecentEvents().recent).toHaveLength(0);
    expect(collectionEnabled).toHaveBeenCalledWith("clientErrors");
  });
  it("正しい報告は 204 で client.error として記録する", async () => {
    const res = await POST(req(JSON.stringify({ kind: "error", message: "boom", path: "/map?q=x" })));
    expect(res.status).toBe(204);
    const { recent } = getRecentEvents();
    expect(recent[0]).toMatchObject({ event: "client.error", fields: { message: "boom", path: "/map" } });
    expect(recordClientError).toHaveBeenCalledTimes(1);
  });

  it("別オリジンは 403", async () => {
    const res = await POST(req("{}", { origin: "https://evil.test" }));
    expect(res.status).toBe(403);
    expect(getRecentEvents().recent).toHaveLength(0);
  });

  it("不正な形は 400、大きすぎる本文は 413", async () => {
    expect((await POST(req("not json"))).status).toBe(400);
    expect((await POST(req(JSON.stringify({ kind: "error", message: "a".repeat(9000) })))).status).toBe(413);
  });

  it("上限はバイト数で判定する（文字数では上限内でも413）", async () => {
    // 3000 文字は 9000 バイト（1 文字 3 バイト）。文字数で数えると上限内に見えてしまう
    const res = await POST(req(JSON.stringify({ kind: "error", message: "あ".repeat(3000) })));
    expect(res.status).toBe(413);
    expect(getRecentEvents().recent).toHaveLength(0);
  });

  it("レート制限に掛かれば何も記録しない", async () => {
    enforceRateLimit.mockResolvedValue(new Response(null, { status: 429 }));
    const res = await POST(req(JSON.stringify({ kind: "error", message: "x" })));
    expect(res.status).toBe(429);
    expect(getRecentEvents().recent).toHaveLength(0);
    expect(recordClientError).not.toHaveBeenCalled();
  });

  it("保存に失敗しても 204 を返す", async () => {
    recordClientError.mockRejectedValue(new Error("db down"));
    const res = await POST(req(JSON.stringify({ kind: "error", message: "x" })));
    expect(res.status).toBe(204);
  });
});
