import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getLocale, getSiteText } from "@/lib/i18n/server";
import { localizePath } from "@/lib/i18n/config";
import { loadStoryOccurrences } from "@/lib/story/occurrences.server";
import { isStoryId } from "@/lib/story/occurrences";
import { OccurrenceLayout } from "./components/OccurrenceLayout";
import OccurrencePosts from "./components/OccurrencePosts";
import StoryMonthCalendar from "./components/StoryMonthCalendar";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSiteText();
  return { title: s("story.meta.title"), description: s("story.meta.description") };
}

export default async function StoryPage({ searchParams }: { searchParams: Promise<{ market?: string; content?: string; month?: string }> }) {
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

  const calendar = await loadStoryOccurrences({ withCounts: true }).catch(() => null);
  const all = calendar?.occurrences ?? [];
  const filter = all.some((row) => row.marketSlug === params.market) ? params.market : undefined;
  const search = filter ? `?market=${encodeURIComponent(filter)}` : "";
  const month = typeof params.month === "string" ? params.month : undefined;

  return (
    <OccurrenceLayout title="近況" bottomMapBack>
      {calendar ? <StoryMonthCalendar key={`${filter ?? ""}:${month ?? ""}`} occurrences={all} today={calendar.today}
        path={path} filter={filter} requestedMonth={month} />
        : <p className="mb-6 text-sm" role="alert">開催回を取得できませんでした。</p>}
      <Link href={`${path}/other${search}`} prefetch={false}
        className="mb-6 flex min-h-tap items-center justify-between gap-2 rounded-card border border-line bg-white px-3 py-2.5 focus-visible:ring-2 focus-visible:ring-leaf-deep">
        <span>
          <span className="block text-sm font-semibold">開催回の指定がない投稿・お知らせ</span>
          <span className="mt-1 block text-xs text-nicchyo-ink/70">開催日を指定していない出店者の近況や、運営のお知らせを見られます。</span>
        </span>
        <ChevronRight size={16} className="shrink-0" aria-hidden />
      </Link>
    </OccurrenceLayout>
  );
}
