import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

// 守りが呼ばれた順番を記録する
const calls: string[] = [];

const sameOrigin = vi.fn();
vi.mock("@/lib/security/requestGuards", () => ({
  requireSameOrigin: () => {
    calls.push("origin");
    return sameOrigin();
  },
}));
const rateLimit = vi.fn();
vi.mock("@/lib/security/rateLimit", () => ({
  enforceRateLimit: (_request: Request, options: unknown) => {
    calls.push("rateLimit");
    return rateLimit(options);
  },
}));
const isEnabled = vi.fn();
vi.mock("@/lib/analytics/collectionSettings.server", () => ({
  isAnalyticsCollectionEnabled: (key: string) => {
    calls.push(`toggle:${key}`);
    return isEnabled(key);
  },
}));
const rpc = vi.fn();
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => {
    calls.push("admin");
    return { rpc };
  },
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/analytics/count", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

describe("POST /api/analytics/count", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.length = 0;
    sameOrigin.mockReturnValue({ ok: true });
    rateLimit.mockResolvedValue(null);
    isEnabled.mockResolvedValue(true);
    rpc.mockResolvedValue({ error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.useRealTimers());

  it("同一オリジン → レート制限 → 検証 → 取得設定 → 数える の順に通り、機能の利用を 1 件数える", async () => {
    const res = await post({ kind: "usage", feature: "consult" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls).toEqual(["origin", "rateLimit", "toggle:featureUsage", "admin"]);
    expect(rateLimit).toHaveBeenCalledWith(expect.objectContaining({ bucket: "analytics-count" }));
    expect(rpc).toHaveBeenCalledWith("increment_usage_daily", { p_feature: "consult" });
  });

  it("言語の使われ方は、言語用の取得設定を確かめてから 1 件数える", async () => {
    const res = await post({ kind: "locale", locale: "en", switched: true });
    expect(res.status).toBe(200);
    expect(calls).toEqual(["origin", "rateLimit", "toggle:localeUsage", "admin"]);
    expect(rpc).toHaveBeenCalledWith("increment_locale_daily", { p_locale: "en", p_switched: true });
  });

  it("丁目は、日曜市の時間帯だけ、丁目用の取得設定を確かめてから 1 件数える", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T10:00:00+09:00")); // 日曜 10 時
    expect((await post({ kind: "chome", area: "3" })).status).toBe(200);
    expect(calls).toEqual(["origin", "rateLimit", "toggle:chomePresence", "admin"]);
    expect(rateLimit.mock.calls).toEqual([[expect.objectContaining({ bucket: "analytics-count" })]]);
    expect(rpc).toHaveBeenCalledWith("increment_chome_presence_10min", { p_area: "3" });

    rpc.mockClear();
    vi.setSystemTime(new Date("2026-12-21T10:00:00+09:00")); // 月曜
    expect(await (await post({ kind: "chome", area: "3" })).json()).toEqual({ ok: true, skipped: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("RPC のエラーに行の中身が付いていても、ログに出さない", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "23514", message: "check violation", details: "Failing row contains (3)" } });
    await post({ kind: "usage", feature: "map" });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("Failing row");
  });

  it("別オリジンなら、レート制限にも数える処理にも進まない", async () => {
    sameOrigin.mockReturnValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await post({ kind: "usage", feature: "map" })).status).toBe(403);
    expect(calls).toEqual(["origin"]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("レート制限に掛かったら、取得設定も読まず数えない", async () => {
    rateLimit.mockResolvedValue(NextResponse.json({ error: "Too many" }, { status: 429 }));
    expect((await post({ kind: "usage", feature: "map" })).status).toBe(429);
    expect(calls).toEqual(["origin", "rateLimit"]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("不正な body は 400 で、数えない", async () => {
    for (const body of [{ kind: "usage", feature: "admin" }, { kind: "locale", locale: "fr", switched: false }, { kind: "other" }, "not json", [1]]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(isEnabled).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("取得設定を止めている（トグル OFF）ときは数えない", async () => {
    isEnabled.mockResolvedValue(false);
    const res = await post({ kind: "usage", feature: "map" });
    expect(await res.json()).toEqual({ ok: true, skipped: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("RPC がエラーを返しても、例外を投げても、来訪者には 200", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "boom" } });
    const res = await post({ kind: "usage", feature: "shop" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    rpc.mockRejectedValueOnce(new Error("network"));
    expect((await post({ kind: "usage", feature: "shop" })).status).toBe(200);
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});
