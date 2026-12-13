import { expect, it } from "vitest";
import { noticeMatchesOccurrence, type StoryNotice, type StoryOccurrence } from "./occurrences";

it("同じ市の単日指定または明示された見どころだけをその回に表示する", () => {
  const run: StoryOccurrence = { marketId: "thu", marketSlug: "mokuyo", marketName: "木曜市", date: "2026-12-17", note: null, status: "open" };
  const notice: StoryNotice = { id: "notice", title: "お知らせ", description: null, market_id: "thu", event_date: run.date, end_date: null, highlight_dates: [] };
  expect(noticeMatchesOccurrence(notice, run)).toBe(true);
  expect(noticeMatchesOccurrence({ ...notice, market_id: "sun" }, run)).toBe(false);
  expect(noticeMatchesOccurrence({ ...notice, end_date: "2026-12-24" }, run)).toBe(false);
  expect(noticeMatchesOccurrence({ ...notice, end_date: "2026-12-24", highlight_dates: [run.date] }, run)).toBe(true);
});
