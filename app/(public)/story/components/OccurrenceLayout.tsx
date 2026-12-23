import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PageContainer, PageShell } from "@/components/ui";
import NavigationBar from "@/app/components/NavigationBar";
import { formatEventTime } from "@/lib/market/calendar";
import type { StoryNotice } from "@/lib/story/occurrences";

export function OccurrenceLayout({ title, back, backLabel, bottomMapBack = false, children }: {
  title: string;
  back?: string;
  backLabel?: string;
  bottomMapBack?: boolean;
  children: React.ReactNode;
}) {
  return (
    <PageShell as="main" bottomNav={bottomMapBack}>
      <PageContainer>
        <header className="mb-5 border-b border-line-warm pb-3 pt-3">
          {back && <Link href={back} prefetch={false} className="inline-flex min-h-tap items-center gap-1 rounded-btn px-1 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-leaf-deep">
            <ChevronLeft size={16} aria-hidden /> {backLabel}
          </Link>}
          <h1 className="text-xl font-bold leading-snug">{title}</h1>
        </header>
        {children}
      </PageContainer>
      {bottomMapBack && <NavigationBar />}
    </PageShell>
  );
}

export function OccurrenceNotices({ notices, failed, title = "運営からのお知らせ" }: { notices: StoryNotice[]; failed: boolean; title?: string }) {
  return (
    <section aria-labelledby="story-notices" className="mb-6">
      <h2 id="story-notices" className="mb-2 font-bold">{title}</h2>
      {failed ? <p role="alert" className="text-sm">お知らせを取得できませんでした。</p>
        : notices.length ? (
          <ul className="grid gap-2">
            {notices.map((notice) => {
              const time = formatEventTime(notice.start_time, notice.end_time);
              return (
                <li key={notice.id} className="rounded-card border border-line bg-white px-3 py-2.5 text-sm">
                  <p className="font-semibold">{notice.title}</p>
                  {(time || notice.location) && (
                    <p className="mt-1 flex flex-wrap gap-x-3 break-words text-xs text-nicchyo-ink/70">
                      {time && <span>時間：{time}</span>}
                      {notice.location && <span className="min-w-0">場所：{notice.location}</span>}
                    </p>
                  )}
                  {notice.description && <p className="mt-1 whitespace-pre-wrap break-words text-nicchyo-ink/70">{notice.description}</p>}
                </li>
              );
            })}
          </ul>
        ) : <p className="rounded-card border border-line-warm px-3 py-2.5 text-sm text-nicchyo-ink/70">お知らせはありません。</p>}
    </section>
  );
}
