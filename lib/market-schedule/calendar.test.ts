import { describe, expect, it } from "vitest";
import { marketOccurrences, occursOn, resolveDay, sundaysBetween, type ScheduleRule } from "./calendar";
const weekly: ScheduleRule = { id: "a", periodId: "p1", locationId: "place", vendorId: "a", start: "2026-11-01", end: null, recurrence: { kind: "weekly" } };
const active = [{ id: "p1", locationId: "place", vendorId: "a", start: "2026-01-01", end: null }, { id: "p2", locationId: "place", vendorId: "b", start: "2026-01-01", end: null }, { id: "p3", locationId: "place", vendorId: "event", start: "2026-01-01", end: null }];
describe("出店予定", () => {
  it("第１・３日曜と隔週は第５日曜をまたぐと異なる", () => {
    const monthly: ScheduleRule = { ...weekly, recurrence: { kind: "monthly", weeks: [1, 3] } };
    const fortnightly: ScheduleRule = { ...weekly, recurrence: { kind: "fortnightly", anchor: "2026-11-01" } };
    expect(occursOn(monthly, "2026-11-29")).toBe(false);
    expect(occursOn(fortnightly, "2026-11-29")).toBe(true);
    expect(occursOn(monthly, "2026-12-06")).toBe(true);
    expect(occursOn(fortnightly, "2026-12-06")).toBe(false);
  });
  it("特定日の変更・休みが基本予定に優先し、未設定と休みを区別する", () => {
    expect(resolveDay("place", "2026-11-08", [weekly], [{ locationId: "place", date: "2026-11-08", vendorId: "event" }], active)).toMatchObject({ state: "scheduled", vendorIds: ["event"], source: "override" });
    expect(resolveDay("place", "2026-11-08", [weekly], [{ locationId: "place", date: "2026-11-08", vendorId: null }], active).state).toBe("closed");
    expect(resolveDay("other", "2026-11-08", [weekly], [], active).state).toBe("unplanned");
  });
  it("同じ日に別店舗の基本予定が重なれば勝手に選ばず競合を返す", () => {
    expect(resolveDay("place", "2026-11-08", [weekly, { ...weekly, id: "b", periodId: "p2", vendorId: "b" }], [], active)).toMatchObject({ state: "conflict", vendorIds: ["a", "b"] });
    expect(resolveDay("place", "2026-11-08", [weekly, { ...weekly, id: "c" }], [], active).state).toBe("scheduled");
  });
  it("木曜市（weekday=4）は木曜だけを予定日として扱い、日曜は拒否する", () => {
    const thursday: ScheduleRule = { ...weekly, start: "2026-11-05", recurrence: { kind: "weekly" } };
    expect(occursOn(thursday, "2026-11-12", 4)).toBe(true);
    expect(occursOn(thursday, "2026-11-19", 4)).toBe(true);
    expect(() => occursOn(thursday, "2026-11-08", 4)).toThrow();
    expect(() => occursOn(weekly, "2026-11-12", 4)).toThrow();
    expect(resolveDay("place", "2026-11-12", [thursday], [], active, 4)).toMatchObject({ state: "scheduled", vendorIds: ["a"] });
    expect(() => resolveDay("place", "2026-11-08", [thursday], [], active, 4)).toThrow();
  });
  it("月またぎの日曜日を列挙し、存在しない日付は拒否する", () => {
    expect(sundaysBetween("2026-11-25", "2026-12-14")).toEqual(["2026-11-29", "2026-12-06", "2026-12-13"]);
    expect(() => sundaysBetween("2026-02-30", "2026-03-31")).toThrow();
    expect(() => occursOn(weekly, "2026-11-09")).toThrow();
  });
});

describe("出店終了と再開", () => {
  it("期間の外は予定を出さず、再開後は同じ店舗の規則を再び表示する", () => {
    const periods = [
      { id: "p1", locationId: "place", vendorId: "a", start: "2026-11-01", end: "2026-11-14" },
      { id: "p4", locationId: "place", vendorId: "a", start: "2026-11-29", end: null },
    ];
    expect(resolveDay("place", "2026-11-08", [weekly], [], periods).state).toBe("scheduled");
    expect(resolveDay("place", "2026-11-15", [weekly], [], periods).state).toBe("unplanned");
    expect(resolveDay("place", "2026-11-29", [weekly], [], periods).state).toBe("unplanned");
    expect(resolveDay("place", "2026-11-29", [{ ...weekly, periodId: "p4" }], [], periods).state).toBe("scheduled");
    expect(resolveDay("place", "2026-11-15", [weekly], [{ locationId: "place", date: "2026-11-15", vendorId: "a" }], periods).state).toBe("conflict");
  });
  it("開催回は市の曜日で数え、曜日外は特別開催だけを足す。休市も状態付きで残す", () => {
    const days = [{ market_date: "2026-12-24", status: "closed" }, { market_date: "2026-12-26", status: "special" }, { market_date: "2026-12-28", status: "open" }];
    expect(marketOccurrences(4, days, "2026-12-23", "2027-01-01")).toEqual([
      { date: "2026-12-24", status: "closed" }, { date: "2026-12-26", status: "special" }, { date: "2026-12-31", status: "open" },
    ]);
    expect(marketOccurrences(0, [], "2026-12-23", "2027-01-01")).toEqual([{ date: "2026-12-27", status: "open" }]);
  });
});
