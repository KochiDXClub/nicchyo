import { describe, expect, it } from "vitest";
import { findSameNameShops, normalizeShopName } from "./shopName";

describe("normalizeShopName", () => {
  it("空白・全角半角・英字の大文字小文字を同じとみなす", () => {
    expect(normalizeShopName(" はな　や ")).toBe(normalizeShopName("はなや"));
    expect(normalizeShopName("ＡＢＣ商店")).toBe(normalizeShopName("abc商店"));
  });
});

describe("findSameNameShops", () => {
  const shops = [
    { id: "1", name: "はなや" },
    { id: "2", name: "ＡＢＣ商店" },
    { id: "3", name: "やまだ" },
  ];
  it("同じ名前の店だけを返す", () => {
    expect(findSameNameShops("ｈａｎａｙａ", shops)).toEqual([]);
    expect(findSameNameShops(" はなや ", shops).map((s) => s.id)).toEqual(["1"]);
    expect(findSameNameShops("abc商店", shops).map((s) => s.id)).toEqual(["2"]);
  });
  it("空の名前では何も一致させない", () => {
    expect(findSameNameShops("   ", shops)).toEqual([]);
  });
});
