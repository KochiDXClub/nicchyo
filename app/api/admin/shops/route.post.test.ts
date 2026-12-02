import { beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.fn();
const logAdminAudit = vi.fn();
const insert = vi.fn();
const deleteVendor = vi.fn();
const markerMaybeSingle = vi.fn();
const fieldUpsert = vi.fn();

vi.mock("@/lib/admin/shopApiGuard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/shopApiGuard")>()),
  guardAdminWrite: (...args: unknown[]) => guard(...args),
}));
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: vi.fn() }));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: (...args: unknown[]) => logAdminAudit(...args) }));

import { POST } from "./route";

const CATEGORY = "00000000-0000-4000-8000-0000000000c1";
const MARKER = "00000000-0000-4000-8000-0000000000a1";

function post(body: unknown) {
  return POST(new Request("https://nicchyo.example/api/admin/shops", { method: "POST", body: JSON.stringify(body) }));
}

const location = { markerId: MARKER, lat: 33.56, lng: 133.53, source: "gps", accuracyM: 12.345 };

beforeEach(() => {
  vi.clearAllMocks();
  logAdminAudit.mockResolvedValue(undefined);
  insert.mockImplementation((values: { id: string }) => ({
    select: () => ({ single: async () => ({ data: { id: values.id }, error: null }) }),
  }));
  markerMaybeSingle.mockResolvedValue({ data: { id: MARKER, store_number: 12 }, error: null });
  fieldUpsert.mockResolvedValue({ error: null });
  deleteVendor.mockReturnValue({ eq: async () => ({ error: null }) });
  const adminClient = {
    from: (table: string) => {
      if (table === "market_locations") {
        return { select: () => ({ eq: () => ({ maybeSingle: () => markerMaybeSingle() }) }) };
      }
      if (table === "field_shop_locations") return { upsert: (...args: unknown[]) => fieldUpsert(...args) };
      return { insert: (...args: unknown[]) => insert(...args), delete: () => deleteVendor() };
    },
  };
  guard.mockImplementation(async (request: Request) => ({
    ctx: { user: { id: "admin-1", email: "a@example.com" }, role: "admin", adminClient, ip: null },
    body: await request.json(),
  }));
});

describe("POST /api/admin/shops（現場での新規登録）", () => {
  it("店名だけで作る。掲載許可は未取得（来訪者には出ない）で、操作ログを残す", async () => {
    const res = await post({ shop_name: "  新しい八百屋 " });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(insert).toHaveBeenCalledWith({ id, shop_name: "新しい八百屋", category_id: null, listing_status: "pending" });
    expect(fieldUpsert).not.toHaveBeenCalled();
    expect(logAdminAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: "admin-1" }),
      expect.objectContaining({ action: "shop_create", targetId: id, targetName: "新しい八百屋" }),
    );
  });

  it("カテゴリを付けて作れる", async () => {
    await post({ shop_name: "花屋", category_id: CATEGORY });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ category_id: CATEGORY, listing_status: "pending" }));
  });

  it("出店位置を付けると、店と位置を一度に記録する（店番は書かない）", async () => {
    const res = await post({ shop_name: "花屋", location });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; markerId: string; markerNumber: number };
    expect(body).toMatchObject({ markerId: MARKER, markerNumber: 12 });
    expect(fieldUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        vendor_id: body.id,
        marker_id: MARKER,
        latitude: 33.56,
        longitude: 133.53,
        source: "gps",
        accuracy_m: 12.3,
      }),
      { onConflict: "vendor_id" },
    );
    expect(fieldUpsert.mock.calls[0][0]).not.toHaveProperty("store_number");
    expect(logAdminAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ details: expect.stringContaining("出店位置 12") }),
    );
  });

  it("存在しない出店位置なら 404 で、店を作らない", async () => {
    markerMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect((await post({ shop_name: "花屋", location })).status).toBe(404);
    expect(insert).not.toHaveBeenCalled();
  });

  it("位置の値が不正なら 400 で、店を作らない", async () => {
    expect((await post({ shop_name: "花屋", location: { ...location, lat: 10 } })).status).toBe(400);
    expect((await post({ shop_name: "花屋", location: { ...location, markerId: "x" } })).status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });

  it("位置の記録に失敗したら、作った店も消して 500 にする（片方だけ残さない）", async () => {
    fieldUpsert.mockResolvedValueOnce({ error: { code: "x" } });
    expect((await post({ shop_name: "花屋", location })).status).toBe(500);
    expect(deleteVendor).toHaveBeenCalledTimes(1);
    expect(logAdminAudit).not.toHaveBeenCalled();
  });

  it("位置の記録が例外で落ちても、作った店を消して 500 にする", async () => {
    fieldUpsert.mockImplementationOnce(() => {
      throw new Error("network");
    });
    expect((await post({ shop_name: "花屋", location })).status).toBe(500);
    expect(deleteVendor).toHaveBeenCalledTimes(1);
    expect(logAdminAudit).not.toHaveBeenCalled();
  });

  it("店名が空・長すぎる・カテゴリが不正なら 400 で、何も作らない", async () => {
    for (const body of [{}, { shop_name: "" }, { shop_name: "   " }, { shop_name: "あ".repeat(101) }, { shop_name: "花屋", category_id: "x" }]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(insert).not.toHaveBeenCalled();
  });

  it("作れなかったら 500（店は残らない）", async () => {
    insert.mockImplementationOnce(() => ({ select: () => ({ single: async () => ({ data: null, error: { code: "x" } }) }) }));
    expect((await post({ shop_name: "花屋" })).status).toBe(500);
    expect(logAdminAudit).not.toHaveBeenCalled();
  });
});
