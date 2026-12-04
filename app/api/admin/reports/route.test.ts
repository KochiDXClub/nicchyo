// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const limit = vi.fn();
const update = vi.fn();

vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: "mod-1", email: "m@example.com", app_metadata: { role: "admin" } } } }) } }),
}));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: async () => {} }));
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.order = () => chain;
    chain.limit = (n: unknown) => (limit(n), chain);
    chain.eq = () => chain;
    chain.update = (row: unknown) => (update(row), chain);
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
    return { from: () => chain };
  },
}));

import { GET, PATCH } from "./route";

const get = (qs: string) => GET(new Request(`http://localhost/api/admin/reports${qs}`));
const patch = (body: unknown) =>
  PATCH(new Request("http://localhost/api/admin/reports", { method: "PATCH", body: JSON.stringify(body) }));

beforeEach(() => vi.clearAllMocks());

describe("GET /api/admin/reports", () => {
  it.each([
    ["?limit=abc", 100],
    ["?limit=0", 1],
    ["?limit=-5", 1],
    ["?limit=999", 200],
    ["?limit=30", 30],
    ["", 100],
  ])("limit を 1〜200 に丸める（%s → %i）", async (qs, expected) => {
    expect((await get(qs)).status).toBe(200);
    expect(limit).toHaveBeenCalledWith(expected);
  });
});

describe("PATCH /api/admin/reports", () => {
  it("対応済みにすると、対応した人と日時を入れる", async () => {
    await patch({ id: "r1", status: "resolved" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: "resolved", resolved_by: "mod-1", resolved_at: expect.any(String) }));
  });

  it("対応中に戻すと、対応済みの印を外す", async () => {
    await patch({ id: "r1", status: "in_review" });
    expect(update).toHaveBeenCalledWith({ status: "in_review", resolved_by: null, resolved_at: null });
  });
});
