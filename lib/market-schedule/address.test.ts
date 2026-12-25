import { describe, expect, it } from "vitest";
import { comparePlaceNumbers, formatMarketAddress, formatPlaceVendorNumber, parseMarketAddress } from "./address";
describe("住所と場所内の店舗番号", () => {
  it("枝番付き住所を別々の場所として扱い、店舗番号と混ぜない", () => {
    const first = parseMarketAddress("１８３－１")!;
    const second = parseMarketAddress("183-2")!;
    expect(formatMarketAddress(first)).toBe("183-1");
    expect(formatMarketAddress(second)).toBe("183-2");
    expect(formatPlaceVendorNumber(first, 1)).toBe("住所 183-1 ／ 店舗1");
    expect(formatPlaceVendorNumber({ main: 512, branch: null }, 2)).toBe("住所 512 ／ 店舗2");
  });
  it("曖昧な表記・ゼロは受け付けず、未設定の店舗番号を明示する", () => {
    for (const value of ["183-1-2", "0", "183-0", "", "1番地"]) expect(parseMarketAddress(value)).toBeNull();
    expect(formatPlaceVendorNumber({ main: 183, branch: 1 }, null)).toContain("店舗番号未設定");
  });
  it("選択欄は住所番号と枝番の順に並べ、住所が無い区画は区画番号を使う", () => {
    const place = (store_number: number, official_number: number | null, branch_number: number | null = null) => ({ store_number, official_number, branch_number });
    const sorted = [place(1, 183, 2), place(100, null), place(2, 21), place(3, 183, 1)].sort(comparePlaceNumbers);
    expect(sorted.map((item) => item.store_number)).toEqual([2, 100, 3, 1]);
  });
});
