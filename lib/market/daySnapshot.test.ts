import { describe, expect, it } from "vitest";
import { buildDaySnapshot, isHeld, type SnapshotInput } from "./daySnapshot";

const DATE = "2026-12-27"; // 日曜日
const market = { id: "m", slug: "nichiyo", name: "日曜市", weekday: 0, is_public: true };
const place = (id: string) => ({ id, market_id: "m", store_number: 1, marker_code: `su-${id}`, official_number: null, branch_number: null, district: null, latitude: 33.56, longitude: 133.53 });
const vendor = (id: string, closed_dates: string[] = []) => ({ id, shop_name: `店${id}`, category_id: "c", closed_dates });
const dated = (vendor_id: string, location_id: string, market_date: string) => ({ id: `${vendor_id}-${market_date}`, vendor_id, location_id, market_date });

function input(overrides: Partial<SnapshotInput> = {}, schedule: Partial<SnapshotInput["schedule"]> = {}): SnapshotInput {
  return {
    market, date: DATE, marketStatus: "open", scheduleEnabled: true,
    schedule: { market, places: [place("p1"), place("p2")], vendors: [], memberships: [], periods: [], rules: [], overrides: [], marketDays: [], legacyAssignments: [], ...schedule },
    vendors: [vendor("a"), vendor("b")],
    places: [{ id: "p1", area_id: "area", road_side: "north" }],
    products: [],
    measurements: { version: 0, items: [] },
    responses: new Map(),
    ...overrides,
  };
}

const weekly = {
  memberships: [{ id: "ma", location_id: "p1", vendor_id: "a", vendor_number: 1 }],
  periods: [{ id: "pa", membership_id: "ma", starts_on: "2026-11-01", ends_on: null }],
  rules: [{ id: "ra", membership_id: "ma", period_id: "pa", cadence: "weekly" as const, starts_on: "2026-11-01", ends_on: null, anchor_on: null, month_weeks: null }],
};

describe("開催日の出店の写し", () => {
  it("予定のある店を、位置と商品（並び順）つきで残し、回答なしは unconfirmed にする", () => {
    const shops = buildDaySnapshot(input({
      products: [
        { vendor_id: "a", name: "小夏", sort_order: 2, price: null },
        { vendor_id: "a", name: "文旦", sort_order: 1, price: 300 },
        { vendor_id: "a", name: "一覧に出さない品", sort_order: null, price: 100 },
      ],
    }, weekly));
    expect(shops).toEqual([expect.objectContaining({
      vendor_id: "a", location_id: "p1", marker_code: "su-p1", area_id: "area", road_side: "north", latitude: 33.56,
      placement: "schedule", attendance: "unconfirmed",
      products: [{ name: "文旦", price: 300 }, { name: "小夏", price: null }],
    })]);
  });

  it("休むと答えた店・出店しない日を登録した店は closed として残す", () => {
    expect(buildDaySnapshot(input({ responses: new Map([["a", false]]) }, weekly))[0].attendance).toBe("closed");
    expect(buildDaySnapshot(input({ vendors: [vendor("a", [DATE])] }, weekly))[0].attendance).toBe("closed");
  });

  it("出店すると答えたが場所の無い店は、位置なしで残す。どちらも無い店は入れない", () => {
    expect(buildDaySnapshot(input({ responses: new Map([["b", true]]) }))).toEqual([
      expect.objectContaining({ vendor_id: "b", location_id: null, placement: null, latitude: null, attendance: "confirmed" }),
    ]);
  });

  it("来訪者に見えない店は入れない", () => {
    expect(buildDaySnapshot(input({ vendors: [vendor("b")], responses: new Map([["a", true]]) }, weekly))).toEqual([]);
  });

  it("予定の公開後は、その日の日付の旧配置だけを使う", () => {
    const legacyAssignments = [dated("a", "p1", DATE), dated("b", "p2", "2026-12-20")];
    expect(buildDaySnapshot(input({}, { legacyAssignments })).map((shop) => [shop.vendor_id, shop.placement])).toEqual([["a", "dated"]]);
  });

  it("あとの日付の旧配置が入っていても、その日の配置を残す", () => {
    const legacyAssignments = [dated("a", "p1", DATE), dated("a", "p2", "2027-01-03")];
    expect(buildDaySnapshot(input({}, { legacyAssignments })).map((shop) => [shop.vendor_id, shop.location_id, shop.placement])).toEqual([["a", "p1", "dated"]]);
  });

  it("予定の公開前の日曜市は、地図に出ていた常設の配置を map として残す", () => {
    const legacyAssignments = [dated("a", "p2", "2026-11-01"), dated("a", "p1", DATE), dated("b", "p2", "2026-12-20"), dated("b", "p1", "2027-01-03")];
    const shops = buildDaySnapshot(input({ scheduleEnabled: false }, { legacyAssignments }));
    expect(shops.map((shop) => [shop.vendor_id, shop.location_id, shop.placement])).toEqual([["a", "p1", "dated"], ["b", "p2", "map"]]);
  });

  it("公開前の日曜市で、同じ区画に前の店の古い配置が残っていても、新しい店だけを置く", () => {
    const legacyAssignments = [dated("a", "p1", "2026-11-01"), dated("b", "p1", "2026-12-20")];
    expect(buildDaySnapshot(input({ scheduleEnabled: false }, { legacyAssignments })).map((shop) => shop.vendor_id)).toEqual(["b"]);
  });

  it("座標の入っていない区画は、場所が無いものとして扱う", () => {
    expect(buildDaySnapshot(input({}, { ...weekly, places: [{ ...place("p1"), latitude: 0, longitude: 0 }] }))).toEqual([]);
  });

  it("曜日外の特別開催には、常設の配置を使わない", () => {
    const legacyAssignments = [dated("a", "p1", "2026-12-20"), dated("b", "p2", "2026-12-29")];
    const shops = buildDaySnapshot(input({ date: "2026-12-29", marketStatus: "special", scheduleEnabled: false }, { legacyAssignments, marketDays: [{ market_date: "2026-12-29", status: "special" }] }));
    expect(shops.map((shop) => shop.vendor_id)).toEqual(["b"]);
  });

  it("その回の割り当てに結びついた寸法だけを使う", () => {
    const overrides = [{ location_id: "p1", market_date: DATE, membership_id: "ma", updated_at: "", revision: 3, is_cleared: false }];
    const size = (assignment_revision: number) => ({ version: 1, items: [{ kind: "allocation" as const, market_date: DATE, vendor_id: "a", location_id: "p1", assignment_revision, width_mm: 2000, depth_mm: 1500, latitude: 33.56, longitude: 133.53, bearing: 90, clearance: null }] });
    expect(buildDaySnapshot(input({ measurements: size(3) }, { ...weekly, overrides }))[0]).toMatchObject({ width_mm: 2000, depth_mm: 1500, bearing: 90 });
    expect(buildDaySnapshot(input({ measurements: size(2) }, { ...weekly, overrides }))[0]).toMatchObject({ width_mm: null, depth_mm: null, bearing: null });
  });
});

it.each([
  ["2026-12-27", "open", true],
  ["2026-12-27", "cancelled", false],
  ["2026-12-27", "closed", false],
  ["2026-12-29", "special", true],
  ["2026-12-29", "open", false],
])("開催日の判定: %s %s → %s", (date, status, held) => {
  expect(isHeld(market, date, status)).toBe(held);
});
