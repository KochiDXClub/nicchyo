// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  content: null as { vendor_id: string } | null,
  user: null as { id: string } | null,
  member: false,
}));

vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/vendor/shopMembership", () => ({ isShopMember: async () => mocks.member }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: mocks.user } }) } }),
}));
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => ({
    rpc: mocks.rpc,
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.gt = () => chain;
      chain.maybeSingle = async () => ({ data: mocks.content, error: null });
      return chain;
    },
  }),
}));

import { POST } from "./route";

const ID = "00000000-0000-4000-8000-000000000001";
const params = { params: Promise.resolve({ id: ID }) };
const post = (body?: unknown) =>
  POST(
    new Request(`http://localhost/api/stories/${ID}/views`, {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    params,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  mocks.content = { vendor_id: "vendor-1" };
  mocks.user = null;
  mocks.member = false;
});

describe("/api/stories/[id]/views", () => {
  it("公開中の近況は ID なしで 1 件数える（本文が無くてもよい・#1069）", async () => {
    expect((await post()).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("increment_content_view", { p_content_id: ID });
  });

  it("古いクライアントが visitorKey を送ってきても使わない", async () => {
    await post({ visitorKey: "old-client" });
    expect(mocks.rpc).toHaveBeenCalledWith("increment_content_view", { p_content_id: ID });
  });

  it("公開中でない近況と、店舗のメンバー自身の閲覧は数えない（応答は同じ形）", async () => {
    mocks.content = null;
    expect(await (await post()).json()).toEqual({ ok: true });

    mocks.content = { vendor_id: "vendor-1" };
    mocks.user = { id: "user-1" };
    mocks.member = true;
    expect(await (await post()).json()).toEqual({ ok: true });

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("数えられなかったら 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect((await post()).status).toBe(500);
  });
});
