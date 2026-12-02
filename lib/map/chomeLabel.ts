/**
 * 丁目の表記（「一丁目」〜「七丁目」）を1か所にまとめる。
 *
 * 地図の保存・表示・AI の文脈は、区画の district に入っている表記を
 * 完全一致で扱う（知らない値は丁目なし）。CSV 取り込みは、利用者の入力
 * （「1」「１」「1丁目」など）を読んでこの表記にする。
 * 丁目の数字（1〜7）との対応は lib/map/chomes.ts の normalizeChomeId が担う。
 */

export const CHOME_LABELS = ["一丁目", "二丁目", "三丁目", "四丁目", "五丁目", "六丁目", "七丁目"] as const;

export type ChomeLabel = (typeof CHOME_LABELS)[number];

const CHOME_LABEL_SET: ReadonlySet<string> = new Set<string>(CHOME_LABELS);

/** 保存されている丁目の表記かどうか（完全一致のみ） */
export function isKnownChomeLabel(value: unknown): value is ChomeLabel {
  return typeof value === "string" && CHOME_LABEL_SET.has(value);
}

/** 保存されている表記をそのまま返す。知らない値・空は undefined（丁目なし） */
export function toKnownChomeLabel(value: string | null | undefined): ChomeLabel | undefined {
  return isKnownChomeLabel(value) ? value : undefined;
}

const toHalfWidth = (value: string) =>
  value.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();

const KANJI_DIGITS = ["一", "二", "三", "四", "五", "六", "七"];

/** 「一丁目」「1丁目」「１」「1」などの入力を丁目の表記にする。読めなければ null（自動では推測しない） */
export function parseChomeLabelInput(value: string): ChomeLabel | null {
  const v = toHalfWidth(value).replace(/\s/g, "");
  if (isKnownChomeLabel(v)) return v;
  const m = v.match(/^([1-7一二三四五六七])(丁目)?$/);
  if (!m) return null;
  const index = /\d/.test(m[1]) ? Number(m[1]) - 1 : KANJI_DIGITS.indexOf(m[1]);
  return CHOME_LABELS[index] ?? null;
}
