import type { Locale } from "@/lib/i18n/config";

const KANJI_NUMBERS: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

/**
 * 丁目の名前を、今のロケールの表示にする。
 * 丁目の名前は市ごとに管理画面で入れる自由な文字列なので、「一丁目」「1丁目」の形だけ "Block 1" にし、
 * それ以外（例: A区）は入れた文字列のまま出す。日本語のときは何もしない。
 */
export function chomeLabelFor(label: string, locale: Locale): string {
  if (locale === "ja") return label;
  const match = /^(\d+|[一二三四五六七八九十])丁目$/.exec(label.trim());
  if (!match) return label;
  const number = /^\d+$/.test(match[1]) ? Number(match[1]) : KANJI_NUMBERS[match[1]];
  return `Block ${number}`;
}
