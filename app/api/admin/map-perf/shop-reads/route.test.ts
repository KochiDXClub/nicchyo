// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST, type ShopReadReport } from "./route";

const { auth, limit } = vi.hoisted(() => ({ auth: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: auth }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: limit, getClientIp: () => "unknown" }));

function request(origin = "https://test.invalid") {
  return new Request("https://test.invalid/api/admin/map-perf/shop-reads", { method: "POST", headers: { origin } });
}

describe("店舗データの取得計測", () => {
  const read = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
    auth.mockResolvedValue({ user: { id: "test-admin" } });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY", "anon-fixture");
    vi.stubGlobal("fetch", read);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("認可・同一オリジン・回数制限を通るまでは計測しない", async () => {
    expect((await POST(request("https://other.invalid"))).status).toBe(403);
    expect(auth).not.toHaveBeenCalled();
    auth.mockResolvedValueOnce({ error: new Response(null, { status: 401 }) });
    expect((await POST(request())).status).toBe(401);
    auth.mockResolvedValueOnce({ error: new Response(null, { status: 403 }) });
    expect((await POST(request())).status).toBe(403);
    limit.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect((await POST(request())).status).toBe(429);
    expect(limit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ identity: "test-admin", limit: 6 }));
    expect(read).not.toHaveBeenCalled();
  });

  it("7表の並列取得を1回だけ行い、空の最終ページも数え、遅い順に集計だけを返す", async () => {
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    read.mockImplementation(async (input: URL, init: RequestInit) => {
      const url = new URL(input.toString());
      if (new Headers(init.headers).get("apikey") !== "anon-fixture") throw new Error("匿名キーが必要");
      if (url.pathname.endsWith("/vendors")) {
        if (!Number(url.searchParams.get("offset"))) {
          return Response.json(Array.from({ length: 1000 }, () => ({ shop_name: "非出力の店舗名" })));
        }
        // 他の表の応答が完了してから、2ページ目だけ時計を進める。
        await new Promise<void>((resolve) => setImmediate(resolve));
        clock = 80;
      }
      if (url.pathname.endsWith("/products")) return Response.json({ message: "非出力の詳細" }, { status: 400 });
      return Response.json([]);
    });
    const response = await POST(request());
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const report: ShopReadReport = await response.json();
    expect(read).toHaveBeenCalledTimes(8);
    expect(report.tables).toHaveLength(7);
    expect(report.tables[0]).toEqual({ label: "vendors", durationMs: 80, pages: 2, rows: 1000, status: "ok" });
    expect(report.durationMs).toBe(80);
    expect(report.tables.find((row) => row.label === "products")?.status).toBe("failed");
    expect(JSON.stringify(report)).not.toContain("非出力");
  });
});
