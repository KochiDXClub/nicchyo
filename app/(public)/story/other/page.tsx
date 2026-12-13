import { getLocale } from "@/lib/i18n/server";
import { localizePath } from "@/lib/i18n/config";
import { noticeMatchesOccurrence } from "@/lib/story/occurrences";
import { loadStoryNotices, loadStoryOccurrences } from "@/lib/story/occurrences.server";
import { OccurrenceLayout, OccurrenceNotices } from "../components/OccurrenceLayout";
import OccurrencePosts from "../components/OccurrencePosts";

export default async function OtherStoriesPage({ searchParams }: { searchParams: Promise<{ market?: string }> }) {
  const [locale, { market }, calendar, notices] = await Promise.all([
    getLocale(), searchParams, loadStoryOccurrences().catch(() => null), loadStoryNotices().catch(() => null),
  ]);
  const path = localizePath("/story", locale);
  const filter = market && calendar?.occurrences.some((row) => row.marketSlug === market) ? `?market=${encodeURIComponent(market)}` : "";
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
