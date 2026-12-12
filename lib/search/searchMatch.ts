import { normalizeSearchText } from './normalizeSearchText';

/**
 * 検索語に当たった部分を、原文の位置（UTF-16 のインデックス）で返す。
 * 一致の判定は検索インデックスと同じ normalizeSearchText（全角半角・カタカナ→ひらがな・小文字）で行うので、
 * 「ばなな」で「バナナ」にも当たる。ハイライトは原文の文字に対して付ける。
 */

export type MatchRange = { start: number; end: number };

/** 店舗カードに並べる、検索語に当たった商品の数の上限 */
export const SEARCH_PRODUCT_PREVIEW_LIMIT = 3;

/** 検索語を正規化して空白で分ける（useShopSearch の分け方と揃える） */
export function splitSearchTerms(query: string): string[] {
  return normalizeSearchText(query.trim())
    .split(/\s+/)
    .filter(Boolean);
}

/** 原文を1文字ずつ正規化し、正規化後の各文字がどの原文の位置から来たかを覚えておく */
function buildNormalizedMap(text: string) {
  let normalized = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const ch of text) {
    const n = normalizeSearchText(ch);
    for (let k = 0; k < n.length; k += 1) {
      starts.push(offset);
      ends.push(offset + ch.length);
    }
    normalized += n;
    offset += ch.length;
  }
  return { normalized, starts, ends };
}

function mergeRanges(ranges: MatchRange[]): MatchRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: MatchRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/** text の中で terms に当たる部分の範囲（重なりは結合済み・出現順） */
export function findMatchRanges(text: string, terms: string[]): MatchRange[] {
  if (!text || terms.length === 0) return [];
  const { normalized, starts, ends } = buildNormalizedMap(text);
  const ranges: MatchRange[] = [];
  for (const term of terms) {
    if (!term) continue;
    let from = 0;
    while (from <= normalized.length - term.length) {
      const at = normalized.indexOf(term, from);
      if (at < 0) break;
      ranges.push({ start: starts[at], end: ends[at + term.length - 1] });
      from = at + term.length;
    }
  }
  return mergeRanges(ranges);
}

/** 商品のうち、検索語に当たるものだけを取り出す。total は当たった商品の総数 */
export function pickMatchingProducts(
  products: string[],
  terms: string[],
  limit: number = SEARCH_PRODUCT_PREVIEW_LIMIT
): { items: string[]; total: number } {
  if (terms.length === 0) return { items: [], total: 0 };
  const matched = products.filter((product) => findMatchRanges(product, terms).length > 0);
  return { items: matched.slice(0, limit), total: matched.length };
}
