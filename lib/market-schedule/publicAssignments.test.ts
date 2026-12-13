import { describe, expect, it, vi } from "vitest";
import { publicDay, managedVendorIdsForDate, publicAssignmentsForDate, publicVendorStatuses } from "./publicAssignments";
import type { ScheduleAdminData } from "./adminTypes";
const data: ScheduleAdminData = {
  places: [{ id: "a", store_number: 1, official_number: 1, branch_number: null, district: null, place_name: null }, { id: "b", store_number: 2, official_number: 2, branch_number: null, district: null, place_name: null }],
  vendors: [{ id: "v1", shop_name: "店1" }, { id: "v2", shop_name: "店2" }],
  memberships: [{ id: "m", location_id: "a", vendor_id: "v1", vendor_number: 1 }],
  periods: [{ id: "p", membership_id: "m", starts_on: "2026-11-01", ends_on: null }],
  rules: [{ id: "r", membership_id: "m", period_id: "p", cadence: "fortnightly", starts_on: "2026-11-01", ends_on: null, anchor_on: "2026-11-01", month_weeks: null }], overrides: [],
};
const legacy = [{ vendor_id: "v1", location_id: "b", market_date: "2026-10-01" }, { vendor_id: "v1", location_id: "a", market_date: "2026-10-08" }, { vendor_id: "v2", location_id: "b", market_date: "2026-10-08" }];
const visible = new Set(["v1", "v2"]);
describe("公開予定への移行", () => {
  it("管理済みの場所は予定を使い、古い日の旧配置は出店予定として扱わない", () => {
    expect(publicAssignmentsForDate(data, "2026-11-01", legacy, visible)).toEqual([{ vendor_id: "v1", location_id: "a", market_date: "2026-11-01" }]);
  });
  it("隔週の休みに古い配置が別の場所へ復活しない", () => {
    expect(publicAssignmentsForDate(data, "2026-11-08", legacy, visible)).toEqual([]);
  });
  it("中止日は旧配置を含め公開しない", () => {
    expect(publicAssignmentsForDate({ ...data, marketDays: [{ market_date: "2026-11-01", status: "cancelled" }] }, "2026-11-01", legacy, visible)).toEqual([]);
  });
  it("公開許可が無い店舗や競合した店舗を配置しない", () => {
    const conflict: ScheduleAdminData = { ...data, memberships: [...data.memberships, { id: "m2", location_id: "a", vendor_id: "v2", vendor_number: 2 }], periods: [...data.periods, { id: "p2", membership_id: "m2", starts_on: "2026-11-01", ends_on: null }], rules: [...data.rules, { ...data.rules[0], id: "r2", period_id: "p2", membership_id: "m2" }] };
    expect(publicAssignmentsForDate(conflict, "2026-11-01", legacy, visible)).toEqual([]);
    expect(publicAssignmentsForDate(data, "2026-11-01", legacy, new Set(["v2"]))).toEqual([]);
  });
  it("当日の旧配置のみ使用し、開始前でも他の日の履歴を表示しない", () => {
    expect(publicAssignmentsForDate(data, "2026-10-25", legacy, visible)).toEqual([]);
    const current = { vendor_id: "v2", location_id: "b", market_date: "2026-10-25" };
    expect(publicAssignmentsForDate(data, "2026-10-25", [...legacy, current], visible)).toEqual([current]);
  });
  it("開始日前の所属は管理中とせず、その日の旧配置を残す", () => {
    const future: ScheduleAdminData = {
      ...data,
      memberships: [...data.memberships, { id: "m2", location_id: "b", vendor_id: "v2", vendor_number: 2 }],
      periods: [...data.periods, { id: "p2", membership_id: "m2", starts_on: "2026-12-01", ends_on: null }],
    };
    expect([...managedVendorIdsForDate(future, "2026-11-08")]).toEqual(["v1"]);
    expect([...managedVendorIdsForDate(future, "2026-12-06")].sort()).toEqual(["v1", "v2"]);
    const kept = { vendor_id: "v2", location_id: "b", market_date: "2026-11-08" };
    expect(publicAssignmentsForDate(future, "2026-11-08", [kept], visible)).toEqual([kept]);
  });
  it("隔週の休み・未設定・休市を区別する", () => {
    expect([...publicVendorStatuses(data, "2026-11-01", ["v1", "v2"]).entries()]).toEqual([["v1", "scheduled"], ["v2", "unknown"]]);
    expect(publicVendorStatuses(data, "2026-11-08", ["v1"]).get("v1")).toBe("not_scheduled");
    expect(publicVendorStatuses({ ...data, marketDays: [{ market_date: "2026-11-08", status: "cancelled" }] }, "2026-11-08", ["v1"]).get("v1")).toBe("market_closed");
  });
  it("同じ日の競合は休みと断定しない", () => {
    const conflict: ScheduleAdminData = { ...data, memberships: [...data.memberships, { id: "m2", location_id: "a", vendor_id: "v2", vendor_number: 2 }], periods: [...data.periods, { id: "p2", membership_id: "m2", starts_on: "2026-11-01", ends_on: null }], rules: [...data.rules, { ...data.rules[0], id: "r2", period_id: "p2", membership_id: "m2" }] };
    expect([...publicVendorStatuses(conflict, "2026-11-01", ["v1", "v2"]).values()]).toEqual(["unknown", "unknown"]);
  });
  it("予定の参照先が欠けた場合は休みと断定しない", () => {
    expect(publicVendorStatuses({ ...data, places: [] }, "2026-11-08", ["v1"]).get("v1")).toBe("unknown");
  });
});

it("出店状況と配置で予定の解決を1回にまとめ、次の取得では変更を反映する", async () => {
  const resolver = await import("./resolve");
  const resolve = vi.spyOn(resolver, "resolveSchedule");
  const date = "2026-11-01";
  try {
    const open = publicDay(data, date, legacy, visible);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(open.statuses.get("v1")).toBe("scheduled");
    expect(open.assignments).toHaveLength(1);
    const changed = publicDay({ ...data, overrides: [{
      location_id: "a", market_date: date, membership_id: null,
      is_cleared: false, revision: 1, updated_at: date,
    }] }, date, legacy, visible);
    expect(changed.statuses.get("v1")).toBe("not_scheduled");
    expect(changed.assignments).toEqual([]);
    expect(resolve).toHaveBeenCalledTimes(2);
  } finally {
    resolve.mockRestore();
  }
});
