import { describe, expect, it } from "vitest";
import { isAttendanceWindow, resolveAttendance, type AttendanceOccurrence } from "./attendance";

const occurrence: AttendanceOccurrence = {
  marketId: "sunday", marketName: "日曜市", marketSlug: "nichiyo",
  date: "2026-12-27", marketStatus: "open",
};

describe("開催回の出店確認", () => {
  it.each([
    ["2026-12-25T14:59:59Z", false],
    ["2026-12-25T15:00:00Z", true],
    ["2026-12-27T14:59:59Z", true],
    ["2026-12-27T15:00:00Z", false],
  ])("JSTで前日と当日だけ受付: %s", (iso, expected) => {
    expect(isAttendanceWindow(occurrence.date, new Date(iso))).toBe(expected);
  });

  it("未回答は出店扱いにしない", () => {
    expect(resolveAttendance(occurrence, [], null).status).toBe("unconfirmed");
    expect(resolveAttendance(occurrence, [], false).status).toBe("closed");
    expect(resolveAttendance(occurrence, [], true).status).toBe("confirmed");
  });

  it.each(["cancelled", "closed"])("市場の %s は本人確認より優先", (marketStatus) => {
    expect(resolveAttendance({ ...occurrence, marketStatus }, [], true))
      .toMatchObject({ status: "closed", marketClosed: true });
  });

  it("店舗の休みは該当する日曜市だけに適用", () => {
    const closedDates = [occurrence.date];
    expect(resolveAttendance(occurrence, closedDates, true))
      .toMatchObject({ status: "closed", marketClosed: false });
    expect(resolveAttendance({ ...occurrence, marketSlug: "mokuyo" }, closedDates, true).status)
      .toBe("confirmed");
    expect(resolveAttendance({ ...occurrence, date: "2027-01-03" }, closedDates, null).status)
      .toBe("unconfirmed");
  });
});
