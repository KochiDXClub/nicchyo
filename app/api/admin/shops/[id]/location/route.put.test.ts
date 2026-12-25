import { beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.fn();
const logAdminAudit = vi.fn();
const upsert = vi.fn();
const markerMaybeSingle = vi.fn();

vi.mock("@/lib/admin/shopApiGuard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/shopApiGuard")>()),
  guardAdminShopWrite: (...args: unknown[]) => guard(...args),
}));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: (...args: unknown[]) => logAdminAudit(...args) }));

import { PUT } from "./route";

const vendorId = "11111111-1111-4111-8111-111111111111";
const MARKER = "22222222-2222-4222-8222-222222222222";

function put(body: unknown) {
  return PUT(new Request("https://nicchyo.example/api/admin/shops/x/location", { method: "PUT", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: vendorId }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  logAdminAudit.mockResolvedValue(undefined);
  markerMaybeSingle.mockResolvedValue({ data: { id: MARKER, store_number: 22 }, error: null });
  upsert.mockResolvedValue({ error: null });
  const adminClient = {
    from: (table: string) => {
      if (table === "vendors") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { shop_name: "花屋" }, error: null }) }) }) };
      if (table === "market_locations") return { select: () => ({ eq: () => ({ maybeSingle: () => markerMaybeSingle() }) }) };
      if (table === "field_shop_locations") return { upsert: (...args: unknown[]) => upsert(...args) };
      throw new Error(`unexpected table ${table}`);
    },
  };
  guard.mockImplementation(async (request: Request) => ({
    ctx: { user: { id: "admin-1", email: "a@example.com" }, role: "admin", adminClient, ip: null, id: vendorId },
    body: await request.json(),
  }));
});

describe("PUT /api/admin/shops/[id]/location（紐づけの保存）", () => {
  it("紐づけの列だけを書く。座標（latitude・longitude・source・accuracy_m）には触れない", async () => {
    const res = await put({ markerId: MARKER });
    expect(res.status).toBe(200);
    const [payload, options] = upsert.mock.calls[0] as [Record<string, unknown>, { onConflict: string }];
    expect(payload).toMatchObject({ vendor_id: vendorId, marker_id: MARKER, updated_by: "admin-1" });
    for (const key of ["latitude", "longitude", "source", "accuracy_m", "store_number"]) {
      expect(payload).not.toHaveProperty(key);
    }
    expect(options).toEqual({ onConflict: "vendor_id" });
  });

  it("markerId の欄が無い保存は 400 で、何も書かない（紐づけを外さない）", async () => {
    expect((await put({ lat: 33.56, lng: 133.53, source: "pin" })).status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("markerId: null は紐づけを外す（座標は残したまま、marker_id だけ null）", async () => {
    const res = await put({ markerId: null });
    expect(res.status).toBe(200);
    expect(upsert.mock.calls[0][0]).toMatchObject({ marker_id: null });
    expect(upsert.mock.calls[0][0]).not.toHaveProperty("latitude");
  });

  it("存在しない出店位置は 404 で、何も書かない", async () => {
    markerMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect((await put({ markerId: MARKER })).status).toBe(404);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("店番の無いマーカーでも、紐づけを操作ログに残す", async () => {
    markerMaybeSingle.mockResolvedValueOnce({ data: { id: MARKER, store_number: null }, error: null });
    await put({ markerId: MARKER });
    expect(logAdminAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ details: expect.stringContaining("紐づけ") }),
    );
  });
});
