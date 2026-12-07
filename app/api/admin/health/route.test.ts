// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const requireAdminApi = vi.fn();
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: () => requireAdminApi() }));

import { GET } from "./route";

beforeEach(() => requireAdminApi.mockReset());

describe("GET /api/admin/health", () => {
  it("管理者でなければ 401 で詳細を返さない", async () => {
    requireAdminApi.mockResolvedValue({
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });
    const res = await GET();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("管理者には環境変数の有無・依存・直近イベントを返し、値は含まない", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-very-secret");
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.order = () => chain;
    chain.limit = () => Promise.resolve({ data: [{ updated_at: new Date().toISOString() }], error: null });
    chain.then = (r: (v: unknown) => unknown) => Promise.resolve({ error: null, count: 1 }).then(r);
    requireAdminApi.mockResolvedValue({ adminClient: { from: () => chain } });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const text = JSON.stringify(await res.json());
    expect(text).not.toContain("svc-very-secret");
    expect(text).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(text).toContain('"dependencies"');
    expect(text).toContain('"events"');
    vi.unstubAllEnvs();
  });
});
