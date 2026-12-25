import { beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.fn();
const logAdminAudit = vi.fn();
const rpc = vi.fn();
const markerMaybeSingle = vi.fn();
let existingVendors: { id: string; shop_name: string | null }[] = [];
let vendorsError: { message: string } | null = null;

vi.mock("@/lib/admin/shopApiGuard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/shopApiGuard")>()),
  guardAdminWrite: (...args: unknown[]) => guard(...args),
}));
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: vi.fn() }));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: (...args: unknown[]) => logAdminAudit(...args) }));

import { POST } from "./route";

const CATEGORY = "00000000-0000-4000-8000-0000000000c1";
const MARKER = "00000000-0000-4000-8000-0000000000a1";
const NEW_ID = "00000000-0000-4000-8000-0000000000b1";

function post(body: unknown) {
  return POST(new Request("https://nicchyo.example/api/admin/shops", { method: "POST", body: JSON.stringify(body) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  logAdminAudit.mockResolvedValue(undefined);
  markerMaybeSingle.mockResolvedValue({ data: { id: MARKER, store_number: 12 }, error: null });
  rpc.mockResolvedValue({ data: NEW_ID, error: null });
  existingVendors = [{ id: "v-existing", shop_name: "はなや" }];
  vendorsError = null;
  const adminClient = {
    from: (table: string) => {
      if (table === "market_locations") {
        return { select: () => ({ eq: () => ({ maybeSingle: () => markerMaybeSingle() }) }) };
      }
      if (table === "vendors") {
        return {
          select: () => ({
            order: () => ({
              range: async (from: number, to: number) =>
                vendorsError ? { data: null, error: vendorsError } : { data: existingVendors.slice(from, to + 1), error: null },
            }),
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
    rpc: (...args: unknown[]) => rpc(...args),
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
    expect(await res.json()).toMatchObject({ ok: true, id: NEW_ID, markerId: null, markerNumber: null });
    expect(rpc).toHaveBeenCalledWith("create_shop_with_marker", {
      p_shop_name: "新しい八百屋",
      p_category_id: null,
      p_marker_id: null,
      p_user_id: "admin-1",
    });
    expect(logAdminAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: "admin-1" }),
      expect.objectContaining({ action: "shop_create", targetId: NEW_ID, targetName: "新しい八百屋" }),
    );
  });

  it("カテゴリを付けて作れる", async () => {
    await post({ shop_name: "花屋", category_id: CATEGORY });
    expect(rpc).toHaveBeenCalledWith("create_shop_with_marker", expect.objectContaining({ p_category_id: CATEGORY }));
  });

  it("出店位置（マーカー）を付けると、店と紐づけを1回の関数で作る。座標は渡さない", async () => {
    const res = await post({ shop_name: "花屋", marker_id: MARKER });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ markerId: MARKER, markerNumber: 12 });
    expect(rpc).toHaveBeenCalledTimes(1);
    const args = rpc.mock.calls[0][1] as Record<string, unknown>;
    expect(args).toMatchObject({ p_marker_id: MARKER });
    expect(args).not.toHaveProperty("p_lat");
    expect(args).not.toHaveProperty("p_store_number");
    expect(logAdminAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ details: expect.stringContaining("出店位置 12") }),
    );
  });

  it("座標を送っても受け取らない（位置はマーカーが持つ）", async () => {
    await post({ shop_name: "花屋", marker_id: MARKER, location: { lat: 33.56, lng: 133.53 }, lat: 33.56, lng: 133.53 });
    const args = rpc.mock.calls[0][1] as Record<string, unknown>;
    expect(Object.keys(args).some((k) => /lat|lng/.test(k))).toBe(false);
  });

  it("存在しない出店位置なら 404 で、関数は呼ばない", async () => {
    markerMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect((await post({ shop_name: "花屋", marker_id: MARKER })).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("出店位置の形が不正なら 400 で、関数は呼ばない", async () => {
    expect((await post({ shop_name: "花屋", marker_id: "x" })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("関数の途中で出店位置が無くなっていたら（P0002）404。店は作られていない", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0002", message: "marker_not_found" } });
    expect((await post({ shop_name: "花屋", marker_id: MARKER })).status).toBe(404);
    expect(logAdminAudit).not.toHaveBeenCalled();
  });

  it("紐づけに失敗したら 500。店も残らない（関数が全部戻す）、操作ログは残さない", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "boom" } });
    expect((await post({ shop_name: "花屋", marker_id: MARKER })).status).toBe(500);
    expect(logAdminAudit).not.toHaveBeenCalled();
  });

  it("店名が空・長すぎる・カテゴリが不正なら 400 で、何も作らない", async () => {
    for (const body of [{}, { shop_name: "" }, { shop_name: "   " }, { shop_name: "あ".repeat(101) }, { shop_name: "花屋", category_id: "x" }]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("同じ名前の店が既にあれば 409 で、作らない（空白・全角半角・大文字小文字の違いも同じ名前）", async () => {
    existingVendors = [{ id: "v-existing", shop_name: "はな や" }, { id: "v-abc", shop_name: "ＡＢＣ商店" }];
    const dup = await post({ shop_name: "はなや" });
    expect(dup.status).toBe(409);
    expect(await dup.json()).toMatchObject({ duplicates: [{ id: "v-existing", name: "はな や" }] });
    expect((await post({ shop_name: "abc商店" })).status).toBe(409);
    expect(rpc).not.toHaveBeenCalled();
    expect(logAdminAudit).not.toHaveBeenCalled();
  });

  it("同じ名前がなければ作れる", async () => {
    expect((await post({ shop_name: "まったく別の店" })).status).toBe(201);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("別の店だと確かめた（confirm_duplicate: true）なら、同じ名前でも作る", async () => {
    const res = await post({ shop_name: "はなや", confirm_duplicate: true });
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("create_shop_with_marker", expect.objectContaining({ p_shop_name: "はなや" }));
  });

  it("店名の確認が取れなければ 500 で、作らない", async () => {
    vendorsError = { message: "boom" };
    expect((await post({ shop_name: "花屋" })).status).toBe(500);
    expect(rpc).not.toHaveBeenCalled();
  });
});
