import { expect, it } from "vitest";
import { getStoryOccurrencePeriod, isStoryId, noticeMatchesOccurrence, STORY_OCCURRENCE_MAX_SPAN_DAYS, type StoryNotice, type StoryOccurrence } from "./occurrences";

it("同じ市の単日指定または明示された見どころだけをその回に表示する", () => {
  const run: StoryOccurrence = { marketId: "thu", marketSlug: "mokuyo", marketName: "木曜市", date: "2026-12-17", note: null, status: "open" };
  const notice: StoryNotice = { id: "notice", title: "お知らせ", description: null, market_id: "thu", event_date: run.date, end_date: null, highlight_dates: [], start_time: null, end_time: null, location: null };
  expect(noticeMatchesOccurrence(notice, run)).toBe(true);
  expect(noticeMatchesOccurrence({ ...notice, market_id: "sun" }, run)).toBe(false);
  expect(noticeMatchesOccurrence({ ...notice, end_date: "2026-12-24" }, run)).toBe(false);
  expect(noticeMatchesOccurrence({ ...notice, end_date: "2026-12-24", highlight_dates: [run.date] }, run)).toBe(true);
});

it("JST の開催期間が、件数・開催回の両 RPC の期間上限内に収まる", () => {
  const { today, p_from, p_to } = getStoryOccurrencePeriod(new Date("2026-12-13T15:00:00Z"));
  expect(today).toBe("2026-12-14");
  expect(p_from).toBe("2026-11-13");
  expect(p_to).toBe("2027-01-10");
  expect((Date.parse(p_to) - Date.parse(p_from)) / 86400000).toBeLessThanOrEqual(STORY_OCCURRENCE_MAX_SPAN_DAYS);
});

it("投稿リンクの UUID 以外を拒否する", () => {
  expect(isStoryId("3f2504e0-4f89-11d3-9a0c-0305e82c3301")).toBe(true);
  expect(isStoryId("not-a-post-id")).toBe(false);
  expect(isStoryId("")).toBe(false);
});
