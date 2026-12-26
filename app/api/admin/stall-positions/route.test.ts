import { beforeEach, describe, expect, it, vi } from "vitest";

const { guard, auth, audit, rpc } = vi.hoisted(() => ({ guard: vi.fn(), auth: vi.fn(), audit: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/admin/shopApiGuard", async (original) => ({ ...(await original<object>()), guardAdminWrite: guard }));
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: auth }));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: audit }));
import { GET, POST } from "./route";

const marketId = "00000000-0000-4000-8000-000000000001";
const locationId = "00000000-0000-4000-8000-000000000002";
const body = { marketId, locationId, expected: null, latitude: 33.5615, longitude: 133.5385, facing: 180, method: "pin", accuracyM: 1 };
const place = { select: () => place, eq: () => place, maybeSingle: async () => ({ data: { store_number: 12 } }) };
const adminClient = { rpc, from: () => place };
const save = (input: unknown) => {
  guard.mockResolvedValue({ ctx: { adminClient, user: { id: "actor" }, role: "admin", ip: null }, body: input });
  return POST(new Request("https://example.test", { method: "POST" }));
};
const read = (query: string) => GET(new Request(`https://example.test/?${query}`));

beforeEach(() => vi.clearAllMocks());

describe("区画の実際の位置", () => {
  it("管理者でなければ、読むことも書くこともできない", async () => {
    auth.mockResolvedValue({ error: new Response(null, { status: 403 }) });
    guard.mockResolvedValue({ error: new Response(null, { status: 403 }) });
    expect((await read(`market=${marketId}`)).status).toBe(403);
    expect((await POST(new Request("https://example.test", { method: "POST" }))).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("保存した人と、画面が読んだ版を渡して追記し、操作の記録を残す", async () => {
    rpc.mockResolvedValue({ data: { status: "ok", version: 5 }, error: null });
    const response = await save({ ...body, expected: 4 });
    expect(await response.json()).toEqual({ ok: true, version: 5 });
    expect(rpc).toHaveBeenCalledWith("record_stall_position", expect.objectContaining({ p_actor: "actor", p_expected: 4, p_location: locationId }));
    expect(audit.mock.calls[0][2]).toMatchObject({ action: "stall_position_record", targetName: "12" });
  });

  it.each([["stale", 409], ["missing", 404], ["far", 422]])("%s なら保存せず、%i を返す", async (status, code) => {
    rpc.mockResolvedValue({ data: { status }, error: null });
    expect((await save(body)).status).toBe(code);
    expect(audit).not.toHaveBeenCalled();
  });

  it.each([{ latitude: 91 }, { method: "gps" }, { accuracyM: 0 }, { facing: 360 }, { expected: undefined }])("正しくない入力 %o は、DB に渡さない", async (wrong) => {
    expect((await save({ ...body, ...wrong })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("市の区画と記録だけを返し、DB の失敗を記録なしと区別する", async () => {
    const rows: Record<string, object[]> = {
      markets: [{ id: marketId, slug: "nichiyo" }],
      market_locations: [{ id: locationId, market_id: marketId }, { id: "other", market_id: "thursday" }],
    };
    const from = (table: string) => {
      const query = { select: () => query, order: () => query, range: async () => ({ data: rows[table], error: null }) };
      return query;
    };
    auth.mockResolvedValue({ adminClient: { rpc, from } });
    rpc.mockResolvedValue({ data: [], error: null });
    for (const query of [`market=${marketId}`, ""]) {
      expect(await (await read(query)).json()).toMatchObject({ market: { id: marketId }, places: [{ id: locationId }], positions: [] });
    }
    expect((await read(`market=${locationId}`)).status).toBe(404);
    expect((await read("market=x")).status).toBe(400);
    rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await read(`market=${marketId}`)).status).toBe(503);
  });
});
