// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const authorizeAdmin = vi.fn();
vi.mock("@/lib/auth/requireAdminApi", () => ({ authorizeAdmin: () => authorizeAdmin() }));

import { GET } from "./route";

beforeEach(() => authorizeAdmin.mockReset());

describe("GET /api/admin/security-signals", () => {
  it("管理者でなければ 401", async () => {
    authorizeAdmin.mockResolvedValue({ user: null, error: "Forbidden" });
    expect((await GET()).status).toBe(401);
  });

  it("管理者には回数を返す（no-store）", async () => {
    authorizeAdmin.mockResolvedValue({ user: { id: "a" }, error: null });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ adminUnauthenticated: 0, adminForbidden: 0, auditWriteFailed: 0 });
  });
});
