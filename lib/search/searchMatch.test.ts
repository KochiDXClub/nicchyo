import { describe, expect, it } from "vitest";

import { findMatchRanges, pickMatchingProducts, splitSearchTerms } from "./searchMatch";

function slices(text: string, terms: string[]) {
  return findMatchRanges(text, terms).map((r) => text.slice(r.start, r.end));
}

describe("splitSearchTerms", () => {
  it("正規化して空白で分ける", () => {
    expect(splitSearchTerms("  ﾊﾅ  ｶﾞ ")).toEqual(["はな", "が"]);
  });
  it("空の入力は空配列", () => {
    expect(splitSearchTerms("   ")).toEqual([]);
  });
});

describe("findMatchRanges", () => {
  it("原文の位置で一致部分を返す", () => {
    expect(slices("花の苗園", ["花"])).toEqual(["花"]);
  });
  it("カタカナの原文にひらがなの検索語が当たる", () => {
    expect(slices("バナナ屋", ["ばなな"])).toEqual(["バナナ"]);
  });
  it("全角英数・大文字小文字を同一視する", () => {
    expect(slices("ＡＢＣ商店", ["abc"])).toEqual(["ＡＢＣ"]);
  });
  it("同じ語が複数回あれば全部返す", () => {
    expect(slices("花と花束", ["花"])).toEqual(["花", "花"]);
  });
  it("重なる範囲は結合する", () => {
    expect(findMatchRanges("ねぎねぎ", ["ねぎ", "ぎね"])).toEqual([{ start: 0, end: 4 }]);
  });
  it("一致しなければ空、語が空なら空", () => {
    expect(findMatchRanges("野菜", ["花"])).toEqual([]);
    expect(findMatchRanges("野菜", [])).toEqual([]);
  });
});

describe("pickMatchingProducts", () => {
  const products = ["花束", "野菜", "ひまわり", "花の苗", "果物"];
  it("一致した商品だけを上限まで取り、総数も返す", () => {
    expect(pickMatchingProducts(products, ["花"], 2)).toEqual({
      items: ["花束", "花の苗"],
      total: 2,
    });
  });
  it("語がなければ何も返さない", () => {
    expect(pickMatchingProducts(products, [])).toEqual({ items: [], total: 0 });
  });
});
