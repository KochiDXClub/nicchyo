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
  searchParams: Promise<{ market?: string; from?: string }>;
}) {
  const [{ market, date }, filters, locale] = await Promise.all([
    params, searchParams, getLocale(),
  ]);
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) notFound();
  const calendar = await loadStoryOccurrences({ month: date.slice(0, 7) }).catch(() => null);
  const path = localizePath("/story", locale);
  const fromCalendar = filters.from === "calendar";
  const backLabel = fromCalendar ? "カレンダーに戻る" : "近況に戻る";
  const query = new URLSearchParams(fromCalendar ? { date } : { month: date.slice(0, 7), date });
  if (filters.market === market) query.set("market", market);
  const back = fromCalendar ? `${localizePath("/calendar", locale)}?${query}` : `${path}?${query}#day-${date}`;
  if (!calendar) return <OccurrenceLayout title="開催回" back={back} backLabel={backLabel}><p role="alert">開催回を取得できませんでした。</p></OccurrenceLayout>;
  const occurrence = calendar.occurrences.find((row) => row.marketSlug === market && row.date === date);
  if (!occurrence) notFound();
  const notices = await loadStoryNotices(occurrence).catch(() => null);
  return (
    <OccurrenceLayout title={`${formatEventDate(date)} ${occurrence.marketName}`} back={back} backLabel={backLabel}>
      <div className="mb-5 rounded-card border border-line-warm bg-sun-soft px-3 py-2 text-sm">
        <p className="font-bold">{storyOccurrenceStatus(occurrence.status, date > calendar.today)}</p>
        {occurrence.note && <p className="mt-1 whitespace-pre-wrap break-words">{occurrence.note}</p>}
      </div>
      <OccurrenceNotices title="開催回のお知らせ" notices={notices?.filter((notice) => noticeMatchesOccurrence(notice, occurrence)) ?? []} failed={!notices} />
      {date < calendar.today && <p className="mb-3 rounded-card border border-line-warm px-3 py-2 text-sm text-nicchyo-ink/75">
        過去の開催回です。投稿は当時の記録で、現在の出店・販売状況とは異なる場合があります。
      </p>}
      <OccurrencePosts query={new URLSearchParams({ market: occurrence.marketId, date }).toString()} />
    </OccurrenceLayout>
  );
}
