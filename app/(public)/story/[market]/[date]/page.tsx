import { notFound } from "next/navigation";
import { formatEventDate } from "@/lib/market/calendar";
import { getLocale } from "@/lib/i18n/server";
import { localizePath } from "@/lib/i18n/config";
import { noticeMatchesOccurrence, storyOccurrenceStatus } from "@/lib/story/occurrences";
import { loadStoryNotices, loadStoryOccurrences } from "@/lib/story/occurrences.server";
import { OccurrenceLayout, OccurrenceNotices } from "../../components/OccurrenceLayout";
import OccurrencePosts from "../../components/OccurrencePosts";

export default async function StoryOccurrencePage({ params, searchParams }: {
  params: Promise<{ market: string; date: string }>;
  searchParams: Promise<{ market?: string }>;
}) {
  const [{ market, date }, filters, locale, calendar] = await Promise.all([
    params, searchParams, getLocale(), loadStoryOccurrences().catch(() => null),
  ]);
  const path = localizePath("/story", locale);
  if (!calendar) return <OccurrenceLayout title="開催回" back={path} backLabel="近況に戻る"><p role="alert">開催回を取得できませんでした。</p></OccurrenceLayout>;
  const occurrence = calendar.occurrences.find((row) => row.marketSlug === market && row.date === date);
  if (!occurrence) notFound();
  const notices = await loadStoryNotices(occurrence).catch(() => null);
  const query = new URLSearchParams({ month: date.slice(0, 7) });
  if (filters.market === market) query.set("market", market);
  const back = `${path}?${query}#day-${date}`;
  return (
    <OccurrenceLayout title={`${formatEventDate(date)} ${occurrence.marketName}`} back={back} backLabel="近況に戻る">
      <div className="mb-5 rounded-card border border-line-warm bg-sun-soft px-3 py-2 text-sm">
        <p className="font-bold">{storyOccurrenceStatus(occurrence.status, date > calendar.today)}</p>
        {occurrence.note && <p className="mt-1 whitespace-pre-wrap break-words">{occurrence.note}</p>}
      </div>
      <OccurrenceNotices notices={notices?.filter((notice) => noticeMatchesOccurrence(notice, occurrence)) ?? []} failed={!notices} />
      <OccurrencePosts query={new URLSearchParams({ market: occurrence.marketId, date }).toString()} />
    </OccurrenceLayout>
  );
}
