import type { ComponentType, ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * 行の一覧（docs/ADMIN_UI.md）。AdminPanel padding="none" の中に置き、行の間に罫を引く。
 * 「対応が必要なこと」「最近の動き」「通知」のような、1行ずつ読む一覧に使う。
 * 列で比べたい一覧は AdminDataTable を使う。
 */
export function AdminList({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <ul aria-label={label} className={cn("divide-y divide-line", className)}>
      {children}
    </ul>
  );
}

type AdminListItemProps = {
  /** 行の主な文 */
  title: ReactNode;
  /** 主な文の下の補足（日時・送り主など） */
  meta?: ReactNode;
  /** 左のアイコン（lucide）。行の種類を見分けるとき */
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  /** 左に置く任意の要素（店番の札など）。icon より自由な形が要るとき。icon と同時には使わない */
  leading?: ReactNode;
  /**
   * 右端（件数の札・操作ボタンなど）。
   * href があるときは行全体がリンクになるので、札・文字だけにする（ボタンやリンクを入れない）
   */
  trailing?: ReactNode;
  /** あると行全体がリンクになる（右に › を出す） */
  href?: string;
  className?: string;
};

export function AdminListItem({ title, meta, icon: Icon, leading, trailing, href, className }: AdminListItemProps) {
  const body = (
    <>
      {leading ?? null}
      {Icon ? (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-btn bg-nicchyo-ink/[0.05] text-nicchyo-ink/70">
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-nicchyo-ink">{title}</span>
        {meta ? <span className="mt-0.5 block text-xs text-nicchyo-ink/70">{meta}</span> : null}
      </span>
      {trailing ? <span className="flex shrink-0 items-center gap-2">{trailing}</span> : null}
      {href ? (
        <ChevronRight
          className="h-4 w-4 shrink-0 text-nicchyo-ink/40 transition-colors group-hover:text-nicchyo-ink/70"
          aria-hidden="true"
        />
      ) : null}
    </>
  );

  const rowClass = "flex min-h-tap items-center gap-3 px-5 py-3";
  return (
    <li className={className}>
      {href ? (
        <Link
          href={href}
          className={cn(
            rowClass,
            "group transition-colors hover:bg-nicchyo-ink/[0.03]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-nicchyo-ink"
          )}
        >
          {body}
        </Link>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
    </li>
  );
}

/**
 * 見出しと値の組（詳細ページの「登録日」「状態」など）。
 * 狭い画面では縦に、広い画面では見出しを左に並べる。
 */
export function AdminDefinitionList({
  items,
  className,
}: {
  items: { label: ReactNode; value: ReactNode; key?: string }[];
  className?: string;
}) {
  return (
    <dl className={cn("divide-y divide-line", className)}>
      {items.map((item, index) => (
        <div key={item.key ?? index} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[10rem_1fr] sm:gap-4">
          <dt className="text-xs font-semibold text-nicchyo-ink/70">{item.label}</dt>
          <dd className="min-w-0 break-words text-sm text-nicchyo-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
