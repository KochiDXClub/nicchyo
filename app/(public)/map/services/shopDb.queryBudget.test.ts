// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { Database } from "@/types/database.types";
import { fetchActiveContentRows, fetchVendorShopBaseRows } from "./shopDb";

// 7表が各1ページに収まる間は店舗数に関係なく最大7回。
// 1,001店では vendors と products が2ページずつになる。
it.each([
  { shops: 1, budget: 7 },
  { shops: 100, budget: 7 },
  { shops: 1001, budget: 9 },
])("公開地図の基本データを $shops 店で最大 $budget 回の問い合わせで取得する", async ({ shops, budget }) => {
  const vendors = Array.from({ length: shops }, (_, i) => ({ id: String(i + 1), shop_name: `店舗${i + 1}` }));
  const products = vendors.map(({ id }) => ({ id: `p-${id}`, vendor_id: id, name: `商品${id}` }));
  const tables: Record<string, object[]> = {
    vendors, products, vendor_owner_profiles: [], categories: [], market_locations: [],
    market_areas: [], location_assignments: [],
  };
  const counts: Record<string, number> = {};
  const client = createClient<Database>("https://map-test.invalid", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      // 実際のクエリビルダーを使い、PostgRESTにリクエストが届く境界だけを置き換える。
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input.toString());
        const table = url.pathname.split("/").pop()!;
        counts[table] = (counts[table] ?? 0) + 1;
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const limit = Math.min(1000, Number(url.searchParams.get("limit") ?? 1000));
        return Response.json(tables[table].slice(offset, offset + limit));
      },
    },
  });

  const { rows, failedTables } = await fetchVendorShopBaseRows(client);
  const actual = Object.values(counts).reduce((sum, count) => sum + count, 0);
  expect(actual, `${shops}店: 期待上限 ${budget}回、実測 ${actual}回。表別 ${JSON.stringify(counts)}`).toBeLessThanOrEqual(budget);
  expect(failedTables).toEqual([]);
  expect(rows.vendors).toEqual(vendors);
  expect(rows.products).toEqual(products);
});

it("店舗情報を再利用しても投稿の有効期限は取得のたびに厳密に判定する", async () => {
  const expires = "2026-11-15T01:00:00.000Z";
  const client = createClient<Database>("https://map-test.invalid", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const params = new URL(input instanceof Request ? input.url : input.toString()).searchParams;
        expect(params.get("status")).toBe("eq.active");
        expect(params.get("expires_at")).toBe("gt." + new Date().toISOString());
        return Response.json(Date.now() < Date.parse(expires) ? [{ id: "post" }] : []);
      },
    },
  });
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(Date.parse(expires) - 1);
    expect(await fetchActiveContentRows(client)).toHaveLength(1);
    vi.setSystemTime(Date.parse(expires));
    expect(await fetchActiveContentRows(client)).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});
