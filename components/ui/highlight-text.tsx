import type { ReactNode } from "react";
import { findMatchRanges } from "@/lib/search/searchMatch";

export type HighlightTextProps = {
  text: string;
  /** 検索語（splitSearchTerms で分けたもの）。空なら原文をそのまま出す */
  terms: string[];
  className?: string;
};

/**
 * 検索語に当たった部分だけを強調して出す。
 * 強調の色はトークン（nicchyo-accent）を使う。見分けやすさのため太字にもする。
 */
export function HighlightText({ text, terms, className }: HighlightTextProps) {
  const ranges = findMatchRanges(text, terms);
  if (ranges.length === 0) {
    return <span className={className}>{text}</span>;
  }

  const parts: ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((range, index) => {
    if (range.start > cursor) parts.push(text.slice(cursor, range.start));
    parts.push(
      <mark
        key={`${range.start}-${index}`}
        className="rounded-sm bg-nicchyo-accent px-0.5 font-bold text-nicchyo-ink"
      >
        {text.slice(range.start, range.end)}
      </mark>
    );
    cursor = range.end;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));

  return <span className={className}>{parts}</span>;
}
