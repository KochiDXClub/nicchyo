import { describe, expect, it } from "vitest";
import { isHeld, occurrenceLabel, publicationText, upcomingOccurrences } from "./occurrences";

const sunday = { id: "sun", slug: "nichiyo", name: "日曜市", weekday: 0, is_public: true };
const thursday = { id: "thu", slug: "mokuyo", name: "木曜市", weekday: 4, is_public: false };

describe("市ごとの開催回", () => {
  it("今日以降の6回を市の開催曜日で並べ、その間の特別開催と休市を状態付きで含む", () => {
    const marketDays = [{ market_date: "2026-12-26", status: "special" }, { market_date: "2026-12-31", status: "closed" }];
    const days = upcomingOccurrences({ market: thursday, marketDays }, "2026-12-25");
    expect(days.map((day) => day.date)).toEqual(["2026-12-26", "2026-12-31", "2027-01-07", "2027-01-14", "2027-01-21", "2027-01-28", "2027-02-04"]);
    expect(days.slice(0, 3).map(occurrenceLabel)).toEqual(["2026-12-26（土） 特別開催", "2026-12-31（木） 休市・中止", "2027-01-07（木）"]);
    expect(days.slice(0, 3).map(isHeld)).toEqual([true, false, true]);
    expect(upcomingOccurrences({ market: sunday, marketDays: [] }, "2026-12-27")[0].date).toBe("2026-12-27");
  });
  it("公開地図に出ない予定を、出ると説明しない", () => {
    expect(publicationText({ market: thursday, enabled: false })).toContain("木曜市は非公開です");
    expect(publicationText({ market: sunday, enabled: false })).toContain("旧配置を使用中");
    expect(publicationText({ market: sunday, enabled: true }, "2026-12-27")).toContain("対象日になると");
    expect(publicationText({ market: sunday, enabled: true }, "2026-12-31")).toContain("曜日外");
  });
});
