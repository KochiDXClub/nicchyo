import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminApi = vi.fn();
const lt = vi.fn();
const or = vi.fn();
const order = vi.fn();
let rows: unknown[] = [];

vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: () => requireAdminApi() }));

import { GET } from "./route";

const VENDOR = "00000000-0000-4000-8000-00000000000a";
const get = (qs: string) => GET(new Request(`http://localhost/api/admin/vendor-activity-logs?${qs}`));

beforeEach(() => {
  vi.clearAllMocks();
  rows = [{ id: 2, actor_name: null, action: "qr.issue", summary: "運営がQRコードを発行した", created_at: "2026-10-03T05:00:00Z" }];
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.eq = () => chain;
  chain.order = (...args: unknown[]) => (order(...args), chain);
  chain.or = (...args: unknown[]) => (or(...args), chain);
  chain.limit = () => chain;
  chain.lt = (...args: unknown[]) => (lt(...args), chain);
  chain.then = (resolve: (value: unknown) => void) => resolve({ data: rows, error: null });
  requireAdminApi.mockResolvedValue({ user: { id: "admin-1" }, role: "admin", adminClient: { from: () => chain } });
});

describe("GET /api/admin/vendor-activity-logs", () => {
  it("管理者でなければ読めない", async () => {
    requireAdminApi.mockResolvedValue({ error: new Response(null, { status: 401 }) });

    expect((await get(`vendorId=${VENDOR}`)).status).toBe(401);
  });

  it("店舗の ID（uuid）と日時の形を確かめる", async () => {
    expect((await get("")).status).toBe(400);
    expect((await get("vendorId=nope")).status).toBe(400);
    expect((await get(`vendorId=${VENDOR}&before=yesterday`)).status).toBe(400);
  });

  it("店舗の操作ログを返す。名前が空のもの（運営・退会したメンバー）にも表示名を付ける", async () => {
    const body = await (await get(`vendorId=${VENDOR}`)).json();

    expect(body).toEqual({
      logs: [
        {
          id: 2,
          actorName: "（退会したメンバーなど）",
          action: "qr.issue",
          label: "QRコードを発行（再発行）した",
          summary: "運営がQRコードを発行した",
          createdAt: "2026-10-03T05:00:00Z",
        },
      ],
      hasMore: false,
    });
  });

  it("PostgREST が返す形（オフセット付き・マイクロ秒）の日時を受け付け、同じ時刻の行が抜けないよう id も使って続きを読む", async () => {
    const createdAt = "2026-10-08T01:23:45.123456+00:00";
    const res = await get(`vendorId=${VENDOR}&${new URLSearchParams({ before: createdAt, beforeId: "42" })}`);

    expect(res.status).toBe(200);
    expect(order).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(order).toHaveBeenCalledWith("id", { ascending: false });
    expect(or).toHaveBeenCalledWith(`created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.42)`);
    expect(lt).not.toHaveBeenCalled();
  });

  it("beforeId が数でなければ 400", async () => {
    expect((await get(`vendorId=${VENDOR}&before=2026-10-03T05:00:00Z&beforeId=abc`)).status).toBe(400);
  });

  it("before だけを渡すと、それより古い分を読む", async () => {
    await get(`vendorId=${VENDOR}&before=2026-10-03T05:00:00Z`);

    expect(lt).toHaveBeenCalledWith("created_at", "2026-10-03T05:00:00Z");
  });
});
