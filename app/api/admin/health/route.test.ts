// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const authorizeAdmin = vi.fn();
const createAdminServiceClientOrNull = vi.fn();
vi.mock("@/lib/auth/requireAdminApi", () => ({
  authorizeAdmin: () => authorizeAdmin(),
  createAdminServiceClientOrNull: () => createAdminServiceClientOrNull(),
}));

import { GET } from "./route";

beforeEach(() => {
  authorizeAdmin.mockReset();
  createAdminServiceClientOrNull.mockReset();
});

describe("GET /api/admin/health", () => {
  it("管理者でなければ 401 で詳細を返さない", async () => {
    authorizeAdmin.mockResolvedValue({ user: null, error: "Forbidden" });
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
    authorizeAdmin.mockResolvedValue({ user: { id: "a" }, error: null });
    createAdminServiceClientOrNull.mockReturnValue({ from: () => chain });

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

  it("service role が無くても 500 にせず、Supabase を fail として報告する", async () => {
    authorizeAdmin.mockResolvedValue({ user: { id: "a" }, error: null });
    createAdminServiceClientOrNull.mockReturnValue(null);
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("fail");
    expect(body.dependencies[0]).toMatchObject({ name: "supabase", status: "fail" });
  });
});
