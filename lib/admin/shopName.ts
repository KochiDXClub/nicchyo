/**
 * 店名の同一判定。全角・半角の違い、空白、英字の大文字小文字を無視して比べる。
 * 現場登録の画面（重複の確認）と API（重複の拒否）で同じ規則を使うため、ここに置く。
 */
export function normalizeShopName(name: string): string {
  return name.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

/** 既存の店名の中から、同じ名前（normalizeShopName で一致）のものを返す */
export function findSameNameShops<T extends { name: string }>(name: string, shops: readonly T[]): T[] {
  const key = normalizeShopName(name);
  return key === "" ? [] : shops.filter((s) => normalizeShopName(s.name) === key);
}
