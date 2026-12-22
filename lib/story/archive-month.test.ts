import { expect, it } from "vitest";
import { getStoryOccurrencePeriod, storyArchiveMonthRange, storyArchiveStart, storyBrowseEnd } from "./occurrences";

it("初月・最終月を丸め、1か月ずつ取得する", () => {
  expect(storyArchiveMonthRange("2025-12", "2026-12-17", "2027-01-13")).toEqual({ p_from: "2025-12-17", p_to: "2025-12-31" });
  expect(storyArchiveMonthRange("2027-01", "2026-12-17", "2027-01-13")).toEqual({ p_from: "2027-01-01", p_to: "2027-01-13" });
  expect(storyArchiveMonthRange("2025-11", "2026-12-17", "2027-01-13")).toBeNull();
  expect(storyArchiveMonthRange("2026-13", "2026-12-17", "2027-01-13")).toBeNull();
  expect(storyArchiveStart("2028-02-29")).toBe("2027-02-28");
});

it("開催日程は8週間まで表示でき、出店者の投稿対象は4週間のまま", () => {
  const { today, p_to } = getStoryOccurrencePeriod(new Date("2026-12-17T03:00:00Z"));
  expect(p_to).toBe("2027-01-13");
  expect(storyBrowseEnd(today)).toBe("2027-02-10");
  expect(storyArchiveMonthRange("2027-02", today, storyBrowseEnd(today)))
    .toEqual({ p_from: "2027-02-01", p_to: "2027-02-10" });
});
