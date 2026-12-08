/**
 * 丁目の表記を扱う。
 *
 * 丁目の名前と並び順は、市ごとの丁目（market_areas）が正本。ここには固定の一覧を持たない。
 * 保存される丁目の表記は、市の丁目の名前（label）そのもの。
 */

/** 保存されている丁目の表記。前後の空白を除いて空でなければそのまま返す。無ければ undefined */
export function toChomeLabel(value: string | null | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

const toHalfWidth = (value: string) =>
  value.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();

const KANJI_DIGIT: Readonly<Record<string, number>> = {
  〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};

/** 漢数字（十・二十三 など）を数にする。読めなければ null */
function parseKanjiNumber(v: string): number | null {
  const tenAt = v.indexOf("十");
  if (tenAt === -1) return v.length === 1 && v in KANJI_DIGIT ? KANJI_DIGIT[v] : null;
  const tensPart = v.slice(0, tenAt);
  const onesPart = v.slice(tenAt + 1);
  const tens = tensPart === "" ? 1 : parseKanjiNumber(tensPart);
  const ones = onesPart === "" ? 0 : parseKanjiNumber(onesPart);
  if (tens === null || ones === null) return null;
  return tens * 10 + ones;
}

/** 丁目の表記（「一丁目」「1丁目」「１」「七」など）から数を読む。読めなければ null */
export function chomeNumberOf(label: string): number | null {
  const v = toHalfWidth(label).replace(/\s/g, "").replace(/丁目$/, "");
  if (/^\d+$/.test(v)) return Number(v);
  return parseKanjiNumber(v);
}

/**
 * 入力（「一丁目」「1丁目」「１」「七」など）を、市の丁目の名前に合わせる。
 * 完全一致を優先し、無ければ数字が一致する名前を返す。合うものが無ければ null（推測しない）。
 */
export function matchChomeLabel(input: string, labels: readonly string[]): string | null {
  const v = toHalfWidth(input).replace(/\s/g, "");
  const exact = labels.find((label) => label === v);
  if (exact !== undefined) return exact;
  const n = chomeNumberOf(v);
  if (n === null) return null;
  return labels.find((label) => chomeNumberOf(label) === n) ?? null;
}

/**
 * 出店位置の丁目。area_id が指す市の丁目の名前を優先し、無ければ district の表記を使う。
 */
export function chomeLabelOfLocation(
  location: { area_id?: string | null; district?: string | null },
  areaLabels: ReadonlyMap<string, string>
): string | undefined {
  if (location.area_id) {
    const label = areaLabels.get(location.area_id);
    if (label !== undefined) return toChomeLabel(label);
  }
  return toChomeLabel(location.district);
}

/**
 * 市の丁目を並び順（sortOrder）どおりの、重複のない名前の一覧にする。
 * 地図編集の区画の並び（西→東）と、丁目の選択肢の順は、ここから読む。
 */
export function orderedChomeLabels(areas: readonly { label: string; sortOrder: number }[]): string[] {
  const sorted = [...areas].sort((a, b) => a.sortOrder - b.sortOrder);
  return [...new Set(sorted.map((area) => area.label))];
}
