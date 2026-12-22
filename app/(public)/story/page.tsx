import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getLocale, getSiteText } from "@/lib/i18n/server";
import { localizePath } from "@/lib/i18n/config";
import { loadStoryOccurrences } from "@/lib/story/occurrences.server";
import { fetchPublicMarkets } from "@/lib/market/publicMarkets.server";
import { getStoryOccurrencePeriod, storyArchiveMonthRange, storyBrowseEnd, isStoryId } from "@/lib/story/occurrences";
import { OccurrenceLayout } from "./components/OccurrenceLayout";
import OccurrencePosts from "./components/OccurrencePosts";
import StoryMonthCalendar from "./components/StoryMonthCalendar";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSiteText();
  return { title: s("story.meta.title"), description: s("story.meta.description") };
}

export default async function StoryPage({ searchParams }: { searchParams: Promise<{ market?: string; content?: string; month?: string; date?: string }> }) {
  const params = await searchParams;
  if (params.content !== undefined && (typeof params.content !== "string" || !isStoryId(params.content))) notFound();
  const locale = await getLocale();
  const path = localizePath("/story", locale);
  if (params.content !== undefined) {
    return (
      <OccurrenceLayout title="近況の投稿" back={path} backLabel="近況に戻る">
        <OccurrencePosts query={new URLSearchParams({ content: params.content }).toString()} openContent />
      </OccurrenceLayout>
    );
  }

  const now = new Date();
  const { today } = getStoryOccurrencePeriod(now);
  const requestedDate = typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;
  const requested = typeof params.month === "string" ? params.month : requestedDate?.slice(0, 7) ?? "";
  const month = storyArchiveMonthRange(requested, today, storyBrowseEnd(today)) ? requested : today.slice(0, 7);
  const [calendar, publicMarkets] = await Promise.all([
    loadStoryOccurrences({ withCounts: true, month, now }).catch(() => null),
    fetchPublicMarkets().catch(() => []),
  ]);
  const all = calendar?.occurrences ?? [];
  const marketOptions = [...new Map([
    ...publicMarkets.map(({ slug, name }) => [slug, name] as const),
    ...all.map(({ marketSlug, marketName }) => [marketSlug, marketName] as const),
  ])];
  const filter = marketOptions.some(([slug]) => slug === params.market) ? params.market : undefined;
  const searchParamsForBack = new URLSearchParams();
  if (filter) searchParamsForBack.set("market", filter);
  if (requested === month) searchParamsForBack.set("month", month);
  if (requestedDate && all.some((row) => row.date === requestedDate && (!filter || row.marketSlug === filter))) searchParamsForBack.set("date", requestedDate);
  const search = searchParamsForBack.size ? `?${searchParamsForBack}` : "";

  return (
    <OccurrenceLayout title="近況" bottomMapBack>
      {calendar ? <StoryMonthCalendar key={`${filter ?? ""}:${month}:${requestedDate ?? ""}`} occurrences={all} today={calendar.today}
        path={path} filter={filter} marketOptions={marketOptions} requestedMonth={month} requestedDate={requestedDate} />
        : <p className="mb-6 text-sm" role="alert">開催回を取得できませんでした。</p>}
      <Link href={`${path}/other${search}`} prefetch={false}
        className="mb-6 flex min-h-tap items-center justify-between gap-2 rounded-card border border-line bg-white px-3 py-2.5 focus-visible:ring-2 focus-visible:ring-leaf-deep">
        <span>
          <span className="block text-sm font-semibold">開催回の指定がない投稿・お知らせ</span>
          <span className="mt-1 block text-xs text-nicchyo-ink/70">開催日を指定していない出店者の近況や、運営のお知らせを見られます。</span>
        </span>
        <ChevronRight size={16} className="shrink-0" aria-hidden />
      </Link>
      <Link href={`${localizePath("/contact", locale)}?category=bug#corrections`} prefetch={false}
        className="mb-6 inline-flex min-h-tap items-center rounded-btn px-2 text-sm font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-leaf-deep">
        情報のまちがいを知らせる
      </Link>
    </OccurrenceLayout>
  );
}
