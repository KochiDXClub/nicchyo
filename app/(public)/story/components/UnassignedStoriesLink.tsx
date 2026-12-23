import Link from "next/link";
import { ChevronRight } from "lucide-react";

export default function UnassignedStoriesLink({ path, filter, month, date }: {
  path: string;
  filter?: string;
  month?: string;
  date?: string;
}) {
  const query = new URLSearchParams();
  if (filter) query.set("market", filter);
  if (month) query.set("month", month);
  if (date) query.set("date", date);

  return (
    <Link href={`${path}/other${query.size ? `?${query}` : ""}`} prefetch={false}
      className="mb-6 flex min-h-tap items-center justify-between gap-2 rounded-card border border-line bg-white px-3 py-2.5 focus-visible:ring-2 focus-visible:ring-leaf-deep">
      <span>
        <span className="block text-sm font-semibold">開催回の指定がない投稿・お知らせ</span>
        <span className="mt-1 block text-xs text-nicchyo-ink/70">開催日を指定していない出店者の近況や、運営のお知らせを見られます。</span>
      </span>
      <ChevronRight size={16} className="shrink-0" aria-hidden />
    </Link>
  );
}
