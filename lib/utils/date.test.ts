import { describe, expect, it } from "vitest";
import { formatJstYmd, formatJstYmdHm, getNextSundayExpiry, getNextSundayLabel } from "./date";

// 時刻は +09:00（日本時間）で固定して渡す。テストを動かす端末のタイムゾーンに左右されない
describe("getNextSundayExpiry", () => {
  it("日本時間の日曜日に呼ばれた場合は、その日の 23:59:59.999（日本時間）を返す", () => {
    // 2026-07-05 は日曜日
    expect(getNextSundayExpiry(new Date("2026-07-05T10:00:00+09:00")).toISOString()).toBe("2026-07-05T14:59:59.999Z");
  });

  it("平日（水曜）に呼ばれた場合は次の日曜を返す", () => {
    expect(getNextSundayExpiry(new Date("2026-07-01T12:00:00+09:00")).toISOString()).toBe("2026-07-05T14:59:59.999Z");
  });

  it("土曜に呼ばれた場合は翌日の日曜を返す", () => {
    expect(getNextSundayExpiry(new Date("2026-07-04T20:00:00+09:00")).toISOString()).toBe("2026-07-05T14:59:59.999Z");
  });

  it("月末をまたぐ場合も正しく次の日曜を返す", () => {
    // 2026-06-30 は火曜日 → 次の日曜は 2026-07-05
    expect(getNextSundayExpiry(new Date("2026-06-30T09:00:00+09:00")).toISOString()).toBe("2026-07-05T14:59:59.999Z");
  });

  it("UTC ではまだ土曜でも、日本時間で日曜になっていれば、その日曜の夜を返す", () => {
    // UTC 7/4（土）16:00 = 日本時間 7/5（日）1:00
    expect(getNextSundayExpiry(new Date("2026-07-04T16:00:00Z")).toISOString()).toBe("2026-07-05T14:59:59.999Z");
  });

  it("UTC ではまだ日曜でも、日本時間で月曜になっていれば、次の週の日曜を返す", () => {
    // UTC 7/5（日）16:00 = 日本時間 7/6（月）1:00
    expect(getNextSundayExpiry(new Date("2026-07-05T16:00:00Z")).toISOString()).toBe("2026-07-12T14:59:59.999Z");
  });
});

describe("getNextSundayLabel", () => {
  it("平日は次の日曜の M/D（日）ラベルを返す", () => {
    expect(getNextSundayLabel(new Date("2026-07-01T12:00:00+09:00"))).toBe("7/5（日）");
  });

  it("日曜は当日のラベルを返す", () => {
    expect(getNextSundayLabel(new Date("2026-07-05T10:00:00+09:00"))).toBe("7/5（日）");
  });

  it("日本時間で月曜になっていれば、UTC ではまだ日曜でも次の週の日曜を返す", () => {
    expect(getNextSundayLabel(new Date("2026-07-05T16:00:00Z"))).toBe("7/12（日）");
  });
});

describe("formatJaDateTime", () => {
  it("月日と時刻を日本語の形で返す。日時として読めない文字は空にする", async () => {
    const { formatJaDateTime } = await import("./date");

    // 日本時間で出す（UTC 5:05 = 日本時間 14:05。UTC 20:30 は日本時間では翌日の 5:30）
    expect(formatJaDateTime("2026-10-03T05:05:00Z")).toBe("10月3日 14:05");
    expect(formatJaDateTime("2026-10-03T20:30:00Z")).toBe("10月4日 05:30");
    expect(formatJaDateTime("2026-10-03T15:00:00Z")).toBe("10月4日 00:00");
    expect(formatJaDateTime("nope")).toBe("");
  });
});

describe("formatJaDate", () => {
  it("日本時間の年月日で返す（UTC では前の日でも、日本では翌日）。日時として読めない文字は空にする", async () => {
    const { formatJaDate } = await import("./date");

    expect(formatJaDate("2026-10-01T00:00:00Z")).toBe("2026年10月1日");
    expect(formatJaDate("2026-09-30T15:30:00Z")).toBe("2026年10月1日");
    expect(formatJaDate("nope")).toBe("");
  });
});

describe("formatJstYmd / formatJstYmdHm", () => {
  it("UTC の時刻を日本時間の日付・時刻で出す（サーバーが UTC でも前日にならない）", () => {
    // UTC 12/9 16:30 = 日本時間 12/10 1:30
    expect(formatJstYmd("2026-12-09T16:30:00Z")).toBe("2026/12/10");
    expect(formatJstYmdHm("2026-12-09T16:30:00Z")).toBe("2026/12/10 01:30");
  });

  it("空・不正な値は fallback を返す", () => {
    expect(formatJstYmd(null)).toBe("-");
    expect(formatJstYmd("not-a-date")).toBe("-");
    expect(formatJstYmdHm(undefined, "未ログイン")).toBe("未ログイン");
  });
});
