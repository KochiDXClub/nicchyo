import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { formatEventDate } from "@/lib/market/calendar";
import { getLocale, getSiteText } from "@/lib/i18n/server";
import { localizePath } from "@/lib/i18n/config";
import { loadStoryOccurrences } from "@/lib/story/occurrences.server";
import { isStoryId, storyOccurrenceStatus } from "@/lib/story/occurrences";
import { OccurrenceLayout } from "./components/OccurrenceLayout";
import OccurrencePosts from "./components/OccurrencePosts";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSiteText();
  return { title: s("story.meta.title"), description: s("story.meta.description") };
}

export default async function StoryPage({ searchParams }: { searchParams: Promise<{ market?: string; content?: string }> }) {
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
  const markets = [...new Map(all.map((row) => [row.marketSlug, row.marketName]))];
  const filter = markets.some(([slug]) => slug === params.market) ? params.market : undefined;
  const search = filter ? `?market=${encodeURIComponent(filter)}` : "";
  const visible = all.filter((row) => !filter || row.marketSlug === filter);
  const today = calendar?.today ?? "";
  const future = visible.filter((row) => row.date >= today);
  const past = visible.filter((row) => row.date < today).reverse();

  const group = (title: string, rows: typeof visible, upcoming: boolean) => (
    <section className="mb-6" aria-label={title}>
      <h2 className="mb-2 font-bold">{title}</h2>
      {rows.length ? (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li key={`${row.marketSlug}-${row.date}`} id={`run-${row.marketSlug}-${row.date}`} className="scroll-mt-4">
              <Link href={`${path}/${encodeURIComponent(row.marketSlug)}/${row.date}${search}`} prefetch={false}
                className="flex items-center justify-between gap-2 rounded-card border border-line bg-white px-3 py-2.5 focus-visible:ring-2 focus-visible:ring-leaf-deep">
                <span className="min-w-0">
                  <span className="block break-words font-semibold">{formatEventDate(row.date)} {row.marketName}</span>
                  <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    <span className={row.status === "closed" || row.status === "cancelled" ? "font-bold text-rose-700" : "text-nicchyo-ink/70"}>
                      {storyOccurrenceStatus(row.status, upcoming && row.date > today)}
                    </span>
                    <span className="tabular-nums">投稿{row.count}件</span>
                  </span>
                </span>
                <ChevronRight size={16} className="shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-nicchyo-ink/70">該当する開催回はありません。</p>}
    </section>
  );

  return (
    <OccurrenceLayout title="近況" back={localizePath("/map", locale)} backLabel="マップにもどる">
      {markets.length > 1 && (
        <nav aria-label="市で絞る" className="mb-4 flex flex-wrap gap-2">
          {([["", "すべて"], ...markets] as [string, string][]).map(([slug, name]) => (
            <Link key={slug} href={slug ? `${path}?market=${encodeURIComponent(slug)}` : path} prefetch={false}
              aria-current={(filter ?? "") === slug ? "page" : undefined}
              className="inline-flex min-h-tap items-center rounded-chip border border-line bg-white px-3 text-sm aria-[current=page]:bg-sun-soft aria-[current=page]:font-bold">
              {name}
            </Link>
          ))}
        </nav>
      )}
      {calendar ? group("これからの開催", future, true)
        : <p className="mb-6 text-sm" role="alert">開催回を取得できませんでした。</p>}
      <Link href={`${path}/other${search}`} prefetch={false}
        className="mb-6 flex min-h-tap items-center justify-between gap-2 rounded-card border border-line bg-white px-3 py-2.5 focus-visible:ring-2 focus-visible:ring-leaf-deep">
        <span>
          <span className="block text-sm font-semibold">開催回の指定がない投稿・お知らせ</span>
          <span className="mt-1 block text-xs text-nicchyo-ink/70">開催日を指定していない出店者の近況や、運営のお知らせを見られます。</span>
        </span>
        <ChevronRight size={16} className="shrink-0" aria-hidden />
      </Link>
      {calendar && group("過去の開催", past, false)}
    </OccurrenceLayout>
  );
}
