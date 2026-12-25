// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), buckets: [] as string[] }));

vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({
  enforceRateLimit: async (_req: Request, opts: { bucket: string }) => {
    mocks.buckets.push(opts.bucket);
    return null;
  },
}));
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
}));

import { GET, POST } from "./route";

const ID = "00000000-0000-4000-8000-000000000001";
const params = { params: Promise.resolve({ id: ID }) };
const post = (body: unknown) =>
  POST(new Request(`http://localhost/api/stories/${ID}/reactions`, { method: "POST", body: JSON.stringify(body) }), params);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.buckets = [];
});

describe("/api/stories/[id]/reactions", () => {
  it("GET は数だけを返す", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ vendor_content_id: ID, cnt: "3" }], error: null });

    const res = await GET(new Request(`http://localhost/api/stories/${ID}/reactions`), params);

    expect(await res.json()).toEqual({ count: 3 });
    expect(mocks.rpc).toHaveBeenCalledWith("get_reaction_counts", { content_ids: [ID] });
  });

  it("GET で行が無ければ 0、読めなければ 0 件として返さず 500", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await (await GET(new Request("http://localhost/x"), params)).json()).toEqual({ count: 0 });

    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    expect((await GET(new Request("http://localhost/x"), params)).status).toBe(500);
  });

  it("押すと +1、外すと −1 を送り、来訪者の ID も日時も渡さない（#1069）", async () => {
    mocks.rpc.mockResolvedValue({ data: 4, error: null });

    expect(await (await post({ reacted: true, visitorKey: "old-client" })).json()).toEqual({ count: 4 });
    expect(mocks.rpc).toHaveBeenLastCalledWith("adjust_content_reaction", { p_content_id: ID, p_delta: 1 });

    await post({ reacted: false });
    expect(mocks.rpc).toHaveBeenLastCalledWith("adjust_content_reaction", { p_content_id: ID, p_delta: -1 });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("外す操作だけ、厳しい回数制限も通す", async () => {
    mocks.rpc.mockResolvedValue({ data: 0, error: null });

    await post({ reacted: true });
    expect(mocks.buckets).toEqual(["story-reactions"]);

    mocks.buckets = [];
    await post({ reacted: false });
    expect(mocks.buckets).toEqual(["story-reactions", "story-reactions-unlike"]);
  });

  it("reacted が真偽値でなければ 400 で、数を動かさない", async () => {
    expect((await post({})).status).toBe(400);
    expect((await post({ reacted: "true" })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("公開中でない投稿（P0002）は 404、そのほかの失敗は 500", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0002", message: "content not found" } });
    expect((await post({ reacted: true })).status).toBe(404);

    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "boom" } });
    expect((await post({ reacted: true })).status).toBe(500);
  });
});
