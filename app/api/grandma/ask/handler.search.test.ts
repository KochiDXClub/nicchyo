// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Shop } from "@/app/(public)/map/data/shops";

vi.mock("@/lib/supabase/adminClient", () => ({
  createTypedAdminClient: () => ({ rpc: async () => ({ data: [] }) }),
}));
vi.mock("@/lib/grandma/prompts/promptStore.server", async () => ({
  fetchAiPrompts: async () => (await import("@/lib/grandma/prompts/promptKeys")).DEFAULT_AI_PROMPTS,
}));
vi.mock("@/lib/ai/conversationSettings.server", () => ({
  fetchAiConversationSettings: async () => ({
    "consult.history_limit": 6,
    "consult.max_turns": 1,
    "consult.max_output_tokens": 500,
  }),
}));
vi.mock("@/lib/guide/spotSupport.server", () => ({ loadSpotSupport: async () => ({ prompt: "" }) }));

const fetchCandidateVendorIds = vi.fn();
vi.mock("@/lib/grandma/vendorSearch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/grandma/vendorSearch")>()),
  fetchCandidateVendorIds: (...args: unknown[]) => fetchCandidateVendorIds(...args),
  fetchSeasonalProductContext: async () => [],
  fetchShopByName: async (_supabase: unknown, name: string) => Object.values(shops).find((shop) => shop.name === name) ?? null,
  fetchShopsByVendorIds: async (_supabase: unknown, ids: string[]) => ids.map((id) => shops[id]),
}));

const requestChatCompletion = vi.fn();
vi.mock("@/lib/ai/openaiFetch", () => ({
  readOpenAiError: async () => ({ summary: "" }),
  requestEmbeddings: async () => new Response(JSON.stringify({ data: [{ embedding: [0.1] }] })),
  requestChatCompletion: (...args: unknown[]) => requestChatCompletion(...args),
}));

import { handleConsultAsk, type ConsultAskInternalOptions } from "./handler";

const shop = (id: number, name: string, products: string[]) =>
  ({ id, vendorId: `v-${id}`, name, category: "", products, lat: 33.56, lng: 133.53 }) as unknown as Shop;
const shops: Record<string, Shop> = {
  "v-1001": shop(1001, "鎌の工房", ["鎌"]),
  "v-1002": shop(1002, "パンのたより", ["パン"]),
};

/** AI の代役。選ぶ店の ID を決めて返す */
function aiPicks(shopIds: number[]) {
  requestChatCompletion.mockImplementation(async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify({
          turns: [{ speakerId: "nichiyosan", text: "答え" }], shopIds, imageUrl: null, followUpQuestion: "", summary: "",
        }) } }],
      })
    )
  );
}

function searchFinds(result: { vendorIds: string[]; confident: string[]; hasNamedMatch: boolean }) {
  fetchCandidateVendorIds.mockResolvedValue({
    vendorIds: result.vendorIds,
    confidentVendorIds: new Set(result.confident),
    hasNamedMatch: result.hasNamedMatch,
    stats: { embedded: 2, placed: 2 },
  });
}

async function ask(text: string, extra: Record<string, unknown> = {}) {
  // 管理画面の対話テストの経路。出どころ・レート制限・不正検知・相談ログを通らない
  const internal = { modelOverride: { def: { id: "test", provider: "openai" } } } as ConsultAskInternalOptions;
  const res = await handleConsultAsk(
    new Request("http://localhost/api/grandma/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, ...extra }),
    }),
    internal
  );
  const body = (await res.json()) as { shopIds?: number[]; errorCode?: string };
  const prompt = String(requestChatCompletion.mock.calls[0]?.[2]?.messages?.[1]?.content ?? "");
  return { body, prompt };
}

describe("handleConsultAsk のお店の候補", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllEnvs());

  it("お店を探す言葉が無くても、売っている物の名前が当たれば候補を AI に渡す", async () => {
    searchFinds({ vendorIds: ["v-1001"], confident: ["v-1001"], hasNamedMatch: true });
    aiPicks([1001]);
    const { body, prompt } = await ask("鎌を探してる");
    expect(prompt).toContain("name:鎌の工房");
    expect(body.shopIds).toEqual([1001]);
  });

  // 「醤油はどこ？」は、売り物の名前が「しょうゆ」だと語が当たらない
  it("お店の質問と言葉から分からなくても候補は渡し、探しているときだけ使うよう AI に伝える", async () => {
    searchFinds({ vendorIds: ["v-1002"], confident: [], hasNamedMatch: false });
    aiPicks([1002]);
    const { body, prompt } = await ask("ブレッドはどこ？");
    expect(prompt).toContain("name:パンのたより");
    expect(prompt).toContain("お店や品物を探している質問のときだけ使い");
    expect(body.shopIds).toEqual([1002]);
  });

  it("お店と関係のない質問で AI が店を選ばなければ、おすすめに出さない", async () => {
    searchFinds({ vendorIds: ["v-1002"], confident: ["v-1002"], hasNamedMatch: false });
    aiPicks([]);
    expect((await ask("トイレはどこ？")).body.shopIds).toEqual([]);
  });

  it("AI がどの店も選ばなかったら、根拠のある店だけをおすすめに出す", async () => {
    searchFinds({ vendorIds: ["v-1002", "v-1001"], confident: ["v-1001"], hasNamedMatch: true });
    aiPicks([]);
    expect((await ask("鎌を買いたい")).body.shopIds).toEqual([1001]);
  });

  it("順位だけで入った店しか無ければ、AI が選ばない限りおすすめに出さない", async () => {
    searchFinds({ vendorIds: ["v-1002"], confident: [], hasNamedMatch: false });
    aiPicks([]);
    expect((await ask("スマホの充電器を買いたい")).body.shopIds).toEqual([]);
  });

  it("お店を決めた相談には、質問に売り物の名前が無い限り、ほかの店を混ぜない", async () => {
    searchFinds({ vendorIds: ["v-1001", "v-1002"], confident: ["v-1001"], hasNamedMatch: false });
    aiPicks([]);
    const { prompt } = await ask("支払い方法は？", { shopName: "鎌の工房" });
    expect(prompt).toContain("name:鎌の工房");
    expect(prompt).not.toContain("name:パンのたより");
    expect(prompt).not.toContain("この店の話をせず");
  });

  it("お店と関係のない質問なら、お店の検索に失敗しても答える", async () => {
    fetchCandidateVendorIds.mockRejectedValue(new Error("公開予定の設定を確認できません"));
    aiPicks([]);
    expect((await ask("トイレはどこ？")).body.errorCode).toBeUndefined();
  });
});
