import { beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.hoisted(() => vi.fn());
const guardById = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock("@/lib/admin/shopApiGuard", () => ({ guardAdminWrite: guard, guardAdminWriteById: guardById }));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: vi.fn() }));
vi.mock("@/lib/categories/server", () => ({ revalidateCategories: vi.fn() }));
vi.mock("@/app/(public)/map/services/shopCache", () => ({ revalidatePublicShops: vi.fn() }));
vi.mock("@/lib/i18n/shopTranslation.server", () => ({ revalidateShopTranslations: vi.fn() }));

import { DELETE, PATCH } from "./route";
import { POST } from "../route";

const ID = "00000000-0000-4000-8000-000000000001";
const params = (id = ID) => ({ params: Promise.resolve({ id }) });
const request = (method: string) => new Request("https://example.test/api/admin/categories", { method });

beforeEach(() => {
  vi.clearAllMocks();
  const ctx = { adminClient: { from }, user: { id: "admin", email: "a@example.test" }, role: "admin", ip: null };
  guard.mockResolvedValue({ ctx, body: { name: "野菜" } });
  guardById.mockResolvedValue({ ctx: { ...ctx, id: ID }, body: { name: "野菜" } });
});

describe("カテゴリーの書き込み API", () => {
  it("同一オリジン・認可・回数制限・id の形の入口で弾かれたら、何も書かない", async () => {
    guard.mockResolvedValue({ error: new Response(null, { status: 403 }) });
    guardById.mockResolvedValue({ error: new Response(null, { status: 403 }) });

    expect((await POST(request("POST"))).status).toBe(403);
    expect((await PATCH(request("PATCH"), params())).status).toBe(403);
    expect((await DELETE(request("DELETE"), params())).status).toBe(403);
    expect(from).not.toHaveBeenCalled();
  });

  it("書き込みごとに別の回数制限のバケットを使い、本文は入口で JSON として読む", async () => {
    guard.mockResolvedValue({ error: new Response(null, { status: 429 }) });
    guardById.mockResolvedValue({ error: new Response(null, { status: 429 }) });
    await POST(request("POST"));
    await PATCH(request("PATCH"), params());
    await DELETE(request("DELETE"), params());

    expect(guard.mock.calls.map(([, rate]) => [rate.bucket, rate.json])).toEqual([["admin-categories-create", true]]);
    expect(guardById.mock.calls.map(([, , rate]) => [rate.bucket, Boolean(rate.json)])).toEqual([
      ["admin-categories-update", true],
      ["admin-categories-delete", false],
    ]);
  });
});
