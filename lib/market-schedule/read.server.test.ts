import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPublicScheduleData, readScheduleData, readScheduleRows, readVendorPlaces } from "./read.server";

it("現場登録ではDBの取得条件に店舗IDを含める", async () => {
  const query = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn() };
  query.select.mockReturnValue(query); query.eq.mockReturnValue(query); query.order.mockReturnValue(query);
  query.range.mockResolvedValue({ data: [{ id: "a" }], error: null });
  const client = { from: vi.fn().mockReturnValue(query) } as unknown as SupabaseClient;
  expect(await readScheduleRows(client, "location_assignments", "id,vendor_id", ["id"], "vendor-a")).toEqual([{ id: "a" }]);
  expect(query.eq).toHaveBeenCalledWith("vendor_id", "vendor-a");
});

it("公開予定には必要なテーブルだけを読み、旧配置履歴や店舗名を取得しない", async () => {
  const tables: string[] = [];
  const query = { select: vi.fn(), order: vi.fn(), range: vi.fn().mockResolvedValue({ data: [], error: null }) };
  query.select.mockReturnValue(query);
  query.order.mockReturnValue(query);
  const client = { from: (table: string) => { tables.push(table); return query; } } as unknown as SupabaseClient;
  const data = await readPublicScheduleData(client);
  expect(tables).toEqual(["markets", "market_locations", "market_place_memberships", "market_place_membership_periods", "market_place_schedule_rules", "market_place_schedule_overrides"]);
  expect(data.legacyAssignments).toEqual([]);
  expect(data.vendors).toEqual([]);
});

it("木曜市の場所や予定は、日曜市の予定の読み込みに混ざらない", async () => {
  const rows: Record<string, unknown[]> = {
    markets: [{ id: "m-sun", slug: "nichiyo" }, { id: "m-thu", slug: "mokuyo" }],
    market_locations: [{ id: "loc-sun", market_id: "m-sun" }, { id: "loc-thu", market_id: "m-thu" }],
    market_place_memberships: [{ id: "mem-sun", location_id: "loc-sun" }, { id: "mem-thu", location_id: "loc-thu" }],
    market_place_membership_periods: [{ id: "p-sun", membership_id: "mem-sun" }, { id: "p-thu", membership_id: "mem-thu" }],
    market_place_schedule_rules: [{ id: "r-sun", membership_id: "mem-sun" }, { id: "r-thu", membership_id: "mem-thu" }],
    market_place_schedule_overrides: [{ location_id: "loc-sun" }, { location_id: "loc-thu" }],
  };
  let current: unknown[] = [];
  const query = { select: vi.fn(), order: vi.fn(), range: vi.fn() };
  query.select.mockReturnValue(query);
  query.order.mockReturnValue(query);
  query.range.mockImplementation(async () => ({ data: current, error: null }));
  const client = { from: (table: string) => { current = rows[table] ?? []; return query; } } as unknown as SupabaseClient;
  const data = await readPublicScheduleData(client);
  expect(data.places.map((place) => place.id)).toEqual(["loc-sun"]);
  expect(data.rules.map((rule) => rule.id)).toEqual(["r-sun"]);
  expect(data.overrides.map((override) => override.location_id)).toEqual(["loc-sun"]);
});

it("管理用の予定は選んだ市だけを返し、休市・旧配置もほかの市と混ぜない", async () => {
  const rows: Record<string, unknown[]> = {
    markets: [{ id: "m-sun", slug: "nichiyo", name: "日曜市", weekday: 0, is_public: true }, { id: "m-thu", slug: "mokuyo", name: "木曜市", weekday: 4, is_public: false }],
    market_locations: [{ id: "loc-sun", market_id: "m-sun" }, { id: "loc-thu", market_id: "m-thu" }],
    market_place_schedule_overrides: [{ location_id: "loc-sun" }, { location_id: "loc-thu" }],
    market_days: [{ market_id: "m-sun", market_date: "2026-12-27" }, { market_id: "m-thu", market_date: "2026-12-24" }],
    location_assignments: [{ id: "a-sun", location_id: "loc-sun" }, { id: "a-thu", location_id: "loc-thu" }],
  };
  const client = { from: (table: string) => {
    const query = { select: () => query, order: () => query, eq: () => query, range: async () => ({ data: rows[table] ?? [], error: null }) };
    return query;
  } } as unknown as SupabaseClient;
  const thu = await readScheduleData(client, { marketId: "m-thu" });
  expect(thu.market).toMatchObject({ slug: "mokuyo", weekday: 4 });
  expect([thu.places.map((p) => p.id), thu.overrides.map((o) => o.location_id), thu.marketDays?.map((d) => d.market_date), thu.legacyAssignments?.map((a) => a.id)])
    .toEqual([["loc-thu"], ["loc-thu"], ["2026-12-24"], ["a-thu"]]);
  expect((await readScheduleData(client)).places.map((p) => p.id)).toEqual(["loc-sun"]);
  const unknown = await readScheduleData(client, { marketId: "m-none" });
  expect([unknown.market, unknown.places]).toEqual([undefined, []]);
});

it("1店舗の出店先は市をまたいで返し、ほかの店の期間や関係のない場所を含めない", async () => {
  const rows: Record<string, Record<string, unknown>[]> = {
    markets: [{ id: "m-sun" }, { id: "m-thu" }],
    market_locations: [{ id: "loc-sun", market_id: "m-sun" }, { id: "loc-thu", market_id: "m-thu" }, { id: "loc-other", market_id: "m-thu" }],
    vendors: [{ id: "v", market_place_id: null }],
    market_place_memberships: [{ id: "mem-sun", location_id: "loc-sun", vendor_id: "v" }, { id: "mem-thu", location_id: "loc-thu", vendor_id: "v" }, { id: "mem-x", location_id: "loc-other", vendor_id: "x" }],
    market_place_membership_periods: [{ id: "p-thu", membership_id: "mem-thu" }, { id: "p-x", membership_id: "mem-x" }],
  };
  const client = { from: (table: string) => {
    let found = rows[table] ?? [];
    const query = {
      select: () => query, order: () => query,
      eq: (field: string, value: string) => { found = found.filter((row) => row[field] === value); return query; },
      range: async () => ({ data: found, error: null }), maybeSingle: async () => ({ data: found[0] ?? null, error: null }),
    };
    return query;
  } } as unknown as SupabaseClient;
  const data = await readVendorPlaces(client, "v");
  expect(data.places.map((place) => place.market_id)).toEqual(["m-sun", "m-thu"]);
  expect(data.memberships.map((item) => item.id)).toEqual(["mem-sun", "mem-thu"]);
  expect(data.periods.map((item) => item.id)).toEqual(["p-thu"]);
});
