import { describe, expect, it } from "vitest";
import type { ShopProfile } from "@/app/(public)/map/types/shopData";
import { nextMarketStatusLabel, upcomingClosedDayLabel, withVendorClosedDay } from "./marketStatus";

describe("upcomingClosedDayLabel", () => {
  // 火曜。次の日曜は 12/13
  const now = new Date("2026-12-08T12:00:00+09:00");
  const shop = { id: 1001, nextMarketStatus: "scheduled", closedDates: ["2026-12-20", "2027-01-03"] } as ShopProfile;

  it("次の日曜より後のいちばん近い出店しない日を出し、英語でも表示する", () => {
    expect(upcomingClosedDayLabel(shop, "ja", now)).toBe("次のお休みは12月20日（日）");
    expect(upcomingClosedDayLabel(shop, "en", now)).toBe("Next day off: Dec 20 (Sun)");
  });

  it("次の日曜（お店のお休み・市の中止とも状況の行が出す）は繰り返さない", () => {
    const withNextSunday = { ...shop, closedDates: ["2026-12-13", "2027-01-03"] };
    expect(upcomingClosedDayLabel({ ...withNextSunday, nextMarketStatus: "vendor_closed" }, "ja", now)).toBe("その次のお休みは1月3日（日）");
    expect(upcomingClosedDayLabel({ ...withNextSunday, nextMarketStatus: "market_closed" }, "ja", now)).toBe("その次のお休みは1月3日（日）");
    expect(upcomingClosedDayLabel({ ...withNextSunday, nextMarketStatus: "vendor_closed" }, "en", now)).toBe("The day off after that: Jan 3 (Sun)");
    expect(upcomingClosedDayLabel({ ...shop, closedDates: ["2026-12-13"] }, "ja", now)).toBeNull();
  });

  it("日曜でない日は（日）と誤って出さずに飛ばす", () => {
    expect(upcomingClosedDayLabel({ ...shop, closedDates: ["2026-12-16", "2026-12-27"] }, "ja", now)).toBe("次のお休みは12月27日（日）");
  });

  it("出店しない日が無い店・日曜市以外の市の店には出さない", () => {
    expect(upcomingClosedDayLabel({ ...shop, closedDates: undefined }, "ja", now)).toBeNull();
    expect(upcomingClosedDayLabel({ ...shop, nextMarketLabel: { name: "木曜市", weekday: 4 } }, "ja", now)).toBeNull();
    expect(upcomingClosedDayLabel({ ...shop, nextMarketLabel: { name: "日曜市", weekday: 0 } }, "ja", now)).toBe("次のお休みは12月20日（日）");
  });
});

it("未設定・休み・休市を区別し、英語でも表示する", () => {
  const shop = { id: 1001, hasMapLocation: false } as ShopProfile;
  expect(nextMarketStatusLabel({ ...shop, nextMarketStatus: "unknown" })).toBe("次の日曜の出店予定を確認中");
  expect(nextMarketStatusLabel({ ...shop, nextMarketStatus: "not_scheduled" })).toBe("次の日曜は出店予定なし");
  expect(nextMarketStatusLabel({ ...shop, nextMarketStatus: "market_closed" })).toBe("次の日曜市は中止・休み");
  expect(nextMarketStatusLabel({ ...shop, nextMarketStatus: "vendor_closed" })).toBe("次の日曜はお店がお休み");
  expect(nextMarketStatusLabel({ ...shop, nextMarketStatus: "vendor_closed" }, "en")).toBe("This shop is closed next Sunday");
  expect(nextMarketStatusLabel({ ...shop, nextMarketStatus: "scheduled" }, "en")).toBe("Scheduled for next Sunday (location to be confirmed)");
});

describe("withVendorClosedDay", () => {
  const shop = { id: 1001, hasMapLocation: true, closedDates: ["2026-12-13", "2026-12-27"] } as ShopProfile;

  it("次の開催日を出店しない日に登録していれば、運営の予定よりお店の休みを出す。地図の位置は変えない", () => {
    for (const status of ["scheduled", "not_scheduled", "unknown", undefined] as const) {
      expect(withVendorClosedDay({ ...shop, nextMarketStatus: status }, "2026-12-13")).toMatchObject({ nextMarketStatus: "vendor_closed", hasMapLocation: true });
    }
  });

  it("当日に「今日出店中」が並んで出ないよう、配置日を外す", () => {
    const placed = { ...shop, nextMarketStatus: "scheduled" as const, assignmentMarketDate: "2026-12-13" };
    expect(withVendorClosedDay(placed, "2026-12-13").assignmentMarketDate).toBeNull();
  });

  it("市全体の中止・休みはお店の休みより優先する", () => {
    expect(withVendorClosedDay({ ...shop, nextMarketStatus: "market_closed" }, "2026-12-13").nextMarketStatus).toBe("market_closed");
  });

  it("次の開催日が出店しない日でなければ、そのまま返す", () => {
    const scheduled = { ...shop, nextMarketStatus: "scheduled" as const };
    expect(withVendorClosedDay(scheduled, "2026-12-20")).toBe(scheduled);
    expect(withVendorClosedDay({ id: 1001, nextMarketStatus: "scheduled" } as ShopProfile, "2026-12-13").nextMarketStatus).toBe("scheduled");
  });
});

it("日曜市以外の市の店は、市名と曜日を出し、日曜に出るように読めない", () => {
  const thursday = { id: 1001, hasMapLocation: true, nextMarketStatus: "scheduled", nextMarketLabel: { name: "木曜市", weekday: 4 } } as ShopProfile;
  expect(nextMarketStatusLabel(thursday)).toBe("木曜市（毎週木曜）に出店予定");
  expect(nextMarketStatusLabel({ ...thursday, nextMarketStatus: "not_scheduled" })).toBe("木曜市（毎週木曜）の出店予定なし");
  // 日曜市の店は従来どおり
  expect(nextMarketStatusLabel({ ...thursday, nextMarketLabel: { name: "日曜市", weekday: 0 } })).toBe("次の日曜は出店予定");
  expect(nextMarketStatusLabel({ ...thursday, nextMarketLabel: null })).toBe("次の日曜は出店予定");
});

it("日曜市以外の市の店の一言も、英語ページでは英語で出す（市名は辞書にあれば訳す）", () => {
  const thursday = { id: 1001, hasMapLocation: true, nextMarketStatus: "scheduled", nextMarketLabel: { name: "木曜市", weekday: 4 } } as ShopProfile;
  expect(nextMarketStatusLabel(thursday, "en")).toBe("Scheduled at the Thursday Market (every Thursday)");
  expect(nextMarketStatusLabel({ ...thursday, hasMapLocation: false }, "en")).toBe("Scheduled at the Thursday Market (every Thursday; location to be confirmed)");
  expect(nextMarketStatusLabel({ ...thursday, nextMarketStatus: "not_scheduled" }, "en")).toBe("Not scheduled at the Thursday Market (every Thursday)");
  expect(nextMarketStatusLabel({ ...thursday, nextMarketStatus: "market_closed" }, "en")).toBe("The next Thursday Market (every Thursday) is closed");
  expect(nextMarketStatusLabel({ ...thursday, nextMarketStatus: "unknown" }, "en")).toBe("The schedule at the Thursday Market (every Thursday) is being confirmed");
  // 辞書に無い市名は日本語のまま差し込む
  expect(nextMarketStatusLabel({ ...thursday, nextMarketLabel: { name: "新しい市", weekday: 6 } }, "en")).toBe("Scheduled at the 新しい市 (every Saturday)");
  // 日本語は今までと同じ文
  expect(nextMarketStatusLabel({ ...thursday, hasMapLocation: false })).toBe("木曜市（毎週木曜）に出店予定（場所を確認中）");
  expect(nextMarketStatusLabel({ ...thursday, nextMarketStatus: "market_closed" })).toBe("木曜市（毎週木曜）は中止・休み");
  expect(nextMarketStatusLabel({ ...thursday, nextMarketStatus: "unknown" })).toBe("木曜市（毎週木曜）の出店予定を確認中");
  // 市名に "$" が入っても置換パターンとして解釈しない
  expect(nextMarketStatusLabel({ ...thursday, nextMarketLabel: { name: "$&市", weekday: 6 } })).toBe("$&市（毎週土曜）に出店予定");
});
