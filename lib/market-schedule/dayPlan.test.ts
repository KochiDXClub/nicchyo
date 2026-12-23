import { describe, expect, it } from "vitest";
import type { ScheduleAdminData } from "./adminTypes";
import { planFor } from "./dayPlan";

const date = "2026-12-27";
const data: ScheduleAdminData = {
  places: ["a","b"].map((id, i) => ({ id, store_number: i+1, official_number: null, branch_number: null, district: null, place_name: null })),
  vendors: [{ id: "v", shop_name: "青空" }],
  memberships: ["a","b"].map(location_id => ({ id: location_id, location_id, vendor_id: "v", vendor_number: 1 })),
  periods: ["a","b"].map(membership_id => ({ id: membership_id, membership_id, starts_on: date, ends_on: null })),
  rules: [], overrides: [],
};
const previous = { location_id: "a", membership_id: "a", revision: 4, market_date: date, is_cleared: false, updated_at: "" };

describe("マップ編集の開催回", () => {
  it("対象区画の有効な登録だけで今回の予定を作る", () => {
    const plan = planFor(data, date);
    expect(plan.edit("a", "b").valid).toBe(false);
    expect(plan.edit("a", "a")).toMatchObject({ valid: true, before: "未設定", after: "青空",
      change: { action: "override", locationId: "a", date, membershipId: "a", mode: "set", expected: null } });
    expect(planFor(data, "2026-12-20").edit("a","a").valid).toBe(false);
    expect(data.overrides).toEqual([]);
  });
  it("同日重複・同じ指定・休市を保存対象にしない", () => {
    const plan = planFor({ ...data, overrides: [previous] }, date);
    expect(plan.edit("b","b")).toMatchObject({ valid: false, conflict: true });
    expect(plan.edit("a","a").valid).toBe(false);
    expect(planFor({ ...data, marketDays: [{ market_date: date, status: "closed" }] }, date).edit("a","a").valid).toBe(false);
  });
  it("解除は規則に戻し、休みと区別する。解除後の版も保持する", () => {
    const plan = planFor({ ...data, overrides: [previous] }, date);
    expect(plan.edit("a","clear")).toMatchObject({ after: "未設定", change: { mode: "clear", expected: 4 } });
    expect(plan.edit("a","closed")).toMatchObject({ after: "休み", change: { mode: "set", membershipId: null, expected: 4 } });
    expect(planFor({ ...data, overrides: [{ ...previous, is_cleared: true }] }, date).edit("a","a").change.expected).toBe(4);
  });
});
