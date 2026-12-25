// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const inserted = vi.fn();
const deleted = vi.fn();
/** 商品の持ち主の確認に使う。null なら「自店の商品が無い」 */
let ownedProduct: { id: string } | null = null;
/** 書き込みの順番（upsert → delete になっているか） */
let calls: string[] = [];
let upsertError: unknown = null;
let deleteError: unknown = null;

vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/vendor/shopContext.server", () => ({
  requireVendorContext: async () => ({ ok: true, vendorId: "shop-1" }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => {
      if (table === "products") {
        return {
          select: () => ({
            eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: ownedProduct, error: null }) }) }),
          }),
        };
      }
      return {
        // 外した旬だけを消す: delete().eq(product_id)[.not(season_id, in, (…))]
        delete: () => ({
          eq: (_col: string, id: string) => {
            const run = (keep: string | null) => {
              calls.push("delete");
              deleted(id, keep);
              return Promise.resolve({ error: deleteError });
            };
            const query = {
              not: (_c: string, _op: string, list: string) => run(list),
              then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
                run(null).then(resolve, reject),
            };
            return query;
          },
        }),
        upsert: async (rows: unknown, options: unknown) => {
          calls.push("upsert");
          inserted(rows, options);
          return { error: upsertError };
        },
      };
    },
  }),
}));

import { POST } from "./route";

const UUID = "11111111-1111-4111-8111-111111111111";
const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/vendor/product-seasons", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );

describe("POST /api/vendor/product-seasons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role");
    ownedProduct = { id: UUID };
    calls = [];
    upsertError = null;
    deleteError = null;
  });

  it("自店の商品なら、選んだ旬を足してから、外した旬だけを消す", async () => {
    const res = await post({ productId: UUID, seasons: ["spring_summer", "winter_spring"] });
    expect(res.status).toBe(200);
    expect(inserted).toHaveBeenCalledWith(
      [
        { product_id: UUID, season_id: 0 },
        { product_id: UUID, season_id: 3 },
      ],
      { onConflict: "product_id,season_id", ignoreDuplicates: true }
    );
    expect(deleted).toHaveBeenCalledWith(UUID, "(0,3)");
    expect(calls).toEqual(["upsert", "delete"]);
  });

  it("旬を全部外したときは、その商品の旬を消すだけで足さない", async () => {
    const res = await post({ productId: UUID, seasons: [] });
    expect(res.status).toBe(200);
    expect(deleted).toHaveBeenCalledWith(UUID, null);
    expect(inserted).not.toHaveBeenCalled();
  });

  it("旬を足すのに失敗したら、元の旬を消さない（全部消えたままにならない）", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    upsertError = { message: "insert failed" };
    const res = await post({ productId: UUID, seasons: ["summer_autumn"] });
    expect(res.status).toBe(500);
    expect(deleted).not.toHaveBeenCalled();
  });

  it("他店の商品（自店のものとして見つからない）には旬を付けられない", async () => {
    ownedProduct = null;
    const res = await post({ productId: UUID, seasons: ["summer_autumn"] });
    expect(res.status).toBe(404);
    expect(deleted).not.toHaveBeenCalled();
    expect(inserted).not.toHaveBeenCalled();
  });

  it("不正な旬や同じ旬の重ねを弾く", async () => {
    expect((await post({ productId: UUID, seasons: ["unknown"] })).status).toBe(400);
    expect((await post({ productId: UUID, seasons: ["summer_autumn", "summer_autumn"] })).status).toBe(400);
    expect(deleted).not.toHaveBeenCalled();
  });
});
