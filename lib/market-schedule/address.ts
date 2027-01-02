/** 市内で一意の住所番号と、その住所の中での店舗番号は別の値。 */
export type MarketAddress = { main: number; branch: number | null };

/** 全角数字・ハイフンと前後の空白を受け付け、住所の枝番を店舗番号と混同しない。 */
export function parseMarketAddress(input: string): MarketAddress | null {
  const normalized = input.normalize("NFKC").trim();
  const match = /^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/.exec(normalized);
  if (!match) return null;
  const main = Number(match[1]);
  const branch = match[2] === undefined ? null : Number(match[2]);
  if (main < 1 || (branch !== null && branch < 1)) return null;
  return { main, branch };
}
export function formatMarketAddress(address: MarketAddress): string {
  return address.branch === null ? String(address.main) : `${address.main}-${address.branch}`;
}
export function formatPlaceVendorNumber(address: MarketAddress, vendorNumber: number | null): string {
  const place = formatMarketAddress(address);
  return vendorNumber === null ? `住所 ${place} ／ 店舗番号未設定` : `住所 ${place} ／ 店舗${vendorNumber}`;
}
/**
 * 場所の呼び名。住所番号があればそれだけを出し、無いときだけ、見分けるための番号（mark。「店番 12」など）を添える。
 * 店番は目印を一意にするだけの番号で、並びや位置の意味は無い。
 */
export function formatPlaceName(main: number | null | undefined, branch: number | null | undefined, mark: string): string {
  return main == null ? `住所未設定（${mark}）` : `住所 ${formatMarketAddress({ main, branch: branch ?? null })}`;
}
type NumberedPlace = { store_number: number; official_number: number | null; branch_number: number | null };
/** 選択欄に並べる順。住所番号・枝番の順。住所が無い場所は後ろに、店番の順で並べる。 */
export function comparePlaceNumbers(a: NumberedPlace, b: NumberedPlace): number {
  if (a.official_number == null || b.official_number == null) {
    return Number(a.official_number == null) - Number(b.official_number == null) || a.store_number - b.store_number;
  }
  return a.official_number - b.official_number || (a.branch_number ?? 0) - (b.branch_number ?? 0);
}
