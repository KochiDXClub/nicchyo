import { getLocale } from "@/lib/i18n/server";
import { localizePath } from "@/lib/i18n/config";
import { noticeMatchesOccurrence } from "@/lib/story/occurrences";
import { loadStoryNotices, loadStoryOccurrences } from "@/lib/story/occurrences.server";
import { OccurrenceLayout, OccurrenceNotices } from "../components/OccurrenceLayout";
import OccurrencePosts from "../components/OccurrencePosts";

export default async function OtherStoriesPage({ searchParams }: { searchParams: Promise<{ market?: string; month?: string; date?: string }> }) {
  const [locale, { market, month, date }, calendar, notices] = await Promise.all([
    getLocale(), searchParams, loadStoryOccurrences().catch(() => null), loadStoryNotices().catch(() => null),
  ]);
  const path = localizePath("/story", locale);
  const back = new URLSearchParams();
  if (market && /^[a-z0-9-]+$/.test(market)) back.set("market", market);
  if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) back.set("month", month);
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) back.set("date", date);
  const filter = back.size ? `?${back}` : "";
  return (
    <OccurrenceLayout title="開催回の指定がない近況" back={`${path}${filter}`} backLabel="近況に戻る">
      <OccurrenceNotices
        notices={notices?.filter((notice) => calendar && !calendar.occurrences.some((row) => noticeMatchesOccurrence(notice, row))) ?? []}
        failed={!notices || !calendar}
      />
      <OccurrencePosts query="unassigned=1" />
    </OccurrenceLayout>
  );
}
