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

// 通常規模とページング境界の両方で、店舗数より商品・割当が多くなるケース。
// 時間ではなく問い合わせ数・同時実行数を上限にし、CI の負荷に左右されない。
it.each([
  { shops: 300, budget: 7, requests: 1 },
  { shops: 1001, budget: 15, requests: 1 },
  { shops: 1001, budget: 15, requests: 4 },
])("$shops 店・1店あたり商品3件と割当2件の読み取りを1回あたり最大 $budget クエリ、同時 $requests リクエストで取得する", async ({ shops, budget, requests }) => {
  const vendors = Array.from({ length: shops }, (_, i) => ({ id: `v-${i}` }));
  const tables = {
    vendors,
    vendor_owner_profiles: vendors.map(({ id }) => ({ vendor_id: id })),
    categories: [{ id: "category" }],
    products: vendors.flatMap(({ id }) => [1, 2, 3].map((n) => ({ id: `p-${id}-${n}`, vendor_id: id }))),
    market_locations: vendors.map(({ id }) => ({ id: `l-${id}` })),
    market_areas: [{ id: "area" }],
    location_assignments: vendors.flatMap(({ id }) => [1, 2].map((n) => ({ id: `a-${id}-${n}`, vendor_id: id }))),
  };
  let totalCalls = 0;
  let activeAcrossRequests = 0;
  let globalPeak = 0;
  const read = async () => {
    const pending = new Set<string>();
    let calls = 0;
    let peak = 0;
    const client = createClient<Database>("https://map-test.invalid", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input) => {
          const url = new URL(input instanceof Request ? input.url : input.toString());
          if (url.origin !== "https://map-test.invalid") throw new Error("テスト外への通信は禁止");
          const table = url.pathname.split("/").pop()! as keyof typeof tables;
          if (!Object.hasOwn(tables, table)) throw new Error(`想定外の問い合わせ: ${table}`);
          if (pending.has(table)) throw new Error(`同一テーブルを並行取得: ${table}`);
          pending.add(table);
          calls++;
          totalCalls++;
          activeAcrossRequests++;
          globalPeak = Math.max(globalPeak, activeAcrossRequests);
          peak = Math.max(peak, pending.size);
          const offset = Number(url.searchParams.get("offset") ?? 0);
          const limit = Math.min(1000, Number(url.searchParams.get("limit") ?? 1000));
          // 進行中の実クエリ数が観測できるよう、応答は次のマイクロタスクへ。
          await Promise.resolve();
          pending.delete(table);
          activeAcrossRequests--;
          return Response.json(tables[table].slice(offset, offset + limit));
        },
      },
    });

    const { rows, failedTables } = await fetchVendorShopBaseRows(client, () => {});
    expect(failedTables).toEqual([]);
    expect(pending.size).toBe(0);
    expect(calls, `${shops}店: ${calls}回`).toBeLessThanOrEqual(budget);
    expect(peak, `${shops}店: 最大${peak}件を並行取得`).toBeLessThanOrEqual(7);
    expect(rows).toEqual({
      vendors: tables.vendors,
      ownerProfiles: tables.vendor_owner_profiles,
      categories: tables.categories,
      products: tables.products,
      locations: tables.market_locations,
      areas: tables.market_areas,
      assignments: tables.location_assignments,
    });
  };
  await Promise.all(Array.from({ length: requests }, () => read()));
  expect(totalCalls).toBeLessThanOrEqual(budget * requests);
  expect(globalPeak).toBeLessThanOrEqual(7 * requests);
  expect(activeAcrossRequests).toBe(0);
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
