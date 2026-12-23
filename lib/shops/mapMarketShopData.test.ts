import { expect, it, vi } from "vitest";
import type { VendorRow, VendorShopBaseRows } from "@/app/(public)/map/services/shopDb";
import type { ScheduleAdminData } from "@/lib/market-schedule/adminTypes";
import { buildMarketShopData, hiddenOnlyVendorIds } from "./mapMarketShopData";

vi.mock("@/lib/categories/server", () => ({ fetchCategories: async () => [] }));
vi.mock("@/lib/i18n/shopTranslation.server", () => ({ applyShopTranslations: async (rows: unknown[]) => rows }));

const sunday = { id: "sun", slug: "nichiyo", name: "日曜市", weekday: 0 };
const thursday = { id: "thu", slug: "mokuyo", name: "木曜市", weekday: 4 };
const sundaySlot = { id: "s", market_id: "sun", latitude: 33.562, longitude: 133.54, store_number: 12, district: null };
const thursdaySlot = { id: "t", market_id: "thu", latitude: 33.556, longitude: 133.531, store_number: 80, district: null };
const vendor = { id: "vendor", shop_name: "テスト商店" } as VendorRow;
const base: VendorShopBaseRows = {
  vendors: [vendor],
  products: [],
  ownerProfiles: [],
  categories: [],
  areas: [],
  locations: [sundaySlot, thursdaySlot],
  assignments: [{ vendor_id: vendor.id, location_id: sundaySlot.id, market_date: "2026-11-15" }],
};
const schedule: ScheduleAdminData = {
  vendors: [],
  places: [{ ...thursdaySlot, official_number: null, branch_number: null, place_name: null }],
  memberships: [{ id: "m", vendor_id: vendor.id, location_id: "t", vendor_number: 1 }],
  periods: [{ id: "p", membership_id: "m", starts_on: "2026-11-12", ends_on: null }],
  rules: [{ id: "r", membership_id: "m", period_id: "p", cadence: "weekly", starts_on: "2026-11-12", ends_on: null, anchor_on: null, month_weeks: null }],
  overrides: [],
};
const plans = new Map([[thursday.id, { date: "2026-11-19", data: schedule }]]);
const ids = new Map([[vendor.id, 1001]]);

it("木曜を選ぶと木曜の区画を優先し、店のIDは公開切替の前も店舗IDにする", async () => {
  const { shops } = await buildMarketShopData(base, [], { markets: [sunday, thursday], initial: thursday }, plans, ids, new Set(), false, "ja");
  expect(shops).toHaveLength(1);
  expect(shops[0]).toMatchObject({
    id: 1001, marketId: thursday.id, lat: thursdaySlot.latitude, lng: thursdaySlot.longitude, position: 80,
    otherMarketLocations: [{ marketId: sunday.id, lat: sundaySlot.latitude, position: 12 }],
  });
});

it("木曜が非公開になったら、キャッシュに木曜の区画や予定が残っていても返さない", async () => {
  const { shops } = await buildMarketShopData(base, [], { markets: [sunday], initial: sunday }, plans, ids, new Set(), false, "ja");
  expect(shops).toHaveLength(1);
  expect(shops[0]).toMatchObject({ id: 1001, marketId: sunday.id, lat: sundaySlot.latitude, position: 12 });
  expect(shops[0].otherMarketLocations).toBeUndefined();
});

it("次の日曜を出店しない日に登録した店は、日曜市ではお休みと出し、木曜市の予定には影響しない", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T12:00:00+09:00")); // 火曜。次の日曜は 11/22、次の木曜は 11/19
  try {
    const closed: VendorShopBaseRows = { ...base, vendors: [{ ...vendor, closed_dates: ["2026-11-22"] }] };
    const legacySunday = await buildMarketShopData(closed, [], { markets: [sunday], initial: sunday }, plans, ids, new Set(), false, "ja");
    expect(legacySunday.shops[0]).toMatchObject({ position: 12, nextMarketStatus: "vendor_closed", assignmentMarketDate: null });

    const thursdayOnly = await buildMarketShopData(closed, [], { markets: [thursday], initial: thursday }, plans, ids, new Set(), true, "ja");
    expect(thursdayOnly.profiles[0]).toMatchObject({ nextMarketStatus: "scheduled", nextMarketLabel: { name: "木曜市", weekday: 4 } });
  } finally {
    vi.useRealTimers();
  }
});

const emptySchedule: ScheduleAdminData = { vendors: [], places: [], memberships: [], periods: [], rules: [], overrides: [] };
const sundayOnlyPlans = new Map([[sunday.id, { date: "2026-11-15", data: emptySchedule }]]);
// 木曜市（非公開）にだけ登録があり、日曜市だけが公開中
const hiddenFor = (rows: VendorShopBaseRows) => hiddenOnlyVendorIds([{ id: sunday.id, schedule: emptySchedule }, { id: thursday.id, schedule }], new Set([sunday.id]), rows);

it("非公開の市にだけ登録された店を非公開扱いにし、公開中の市に予定か旧配置があれば外す", () => {
  expect([...hiddenFor({ ...base, assignments: [] })]).toEqual([vendor.id]);
  expect([...hiddenFor(base)]).toEqual([]);
  const sundayMember = hiddenOnlyVendorIds([{ id: sunday.id, schedule: { memberships: [{ id: "s", vendor_id: vendor.id, location_id: "s", vendor_number: 1 }] } }, { id: thursday.id, schedule }], new Set([sunday.id]), { ...base, assignments: [] });
  expect([...sundayMember]).toEqual([]);
});

it("非公開の市にだけ登録された店でも、公開中の市に旧配置があれば地図とプロフィールに出す", async () => {
  const { shops, profiles } = await buildMarketShopData(base, [], { markets: [sunday], initial: sunday }, sundayOnlyPlans, ids, hiddenFor(base), true, "ja");
  expect(shops).toHaveLength(1);
  expect(shops[0]).toMatchObject({ vendorId: vendor.id, lat: sundaySlot.latitude, position: 12 });
  expect(profiles.map((profile) => profile.vendorId)).toEqual([vendor.id]);
});

it("非公開の市にだけ登録された店は、旧配置の日付と違う週や休市の日も、プロフィールは残す", async () => {
  const otherWeek = new Map([[sunday.id, { date: "2026-11-22", data: emptySchedule }]]);
  const cancelled = new Map([[sunday.id, { date: "2026-11-15", data: { ...emptySchedule, marketDays: [{ market_date: "2026-11-15", status: "cancelled" }] } }]]);
  for (const plan of [otherWeek, cancelled]) {
    const { shops, profiles } = await buildMarketShopData(base, [], { markets: [sunday], initial: sunday }, plan, ids, hiddenFor(base), true, "ja");
    expect(shops).toHaveLength(0);
    expect(profiles.map((profile) => profile.vendorId)).toEqual([vendor.id]);
  }
});

it("非公開の市にだけ登録され、公開中の市に配置が無い店は出さない", async () => {
  const unplaced = { ...base, assignments: [] };
  const { shops, profiles } = await buildMarketShopData(unplaced, [], { markets: [sunday], initial: sunday }, sundayOnlyPlans, ids, hiddenFor(unplaced), true, "ja");
  expect(shops).toHaveLength(0);
  expect(profiles).toHaveLength(0);
});
