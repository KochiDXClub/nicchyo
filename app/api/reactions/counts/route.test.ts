import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
}));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
import { GET } from "./route";

const ID = "11111111-1111-4111-8111-111111111111";
const url = (query: string) => new Request(`https://example.test/api/reactions/counts?${query}`);

it("投稿ごとのハート数だけを返し、どの投稿にハートしたかは問い合わせない（#1069）", async () => {
  mocks.rpc.mockResolvedValue({ data: [{ vendor_content_id: ID, cnt: "5" }], error: null });

  // 古いクライアントが visitorKey を付けてきても使わない
  const response = await GET(url(`ids=${ID}&visitorKey=vk`));

  expect(await response.json()).toEqual({ counts: { [ID]: 5 } });
  expect(mocks.rpc).toHaveBeenCalledWith("get_reaction_counts", { content_ids: [ID] });
  expect(mocks.from).not.toHaveBeenCalled();
});

it("数を読めなかったら 500 にする", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
  const response = await GET(url(`ids=${ID}`));
  expect(response.status).toBe(500);
});
