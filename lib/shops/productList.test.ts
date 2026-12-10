import { describe, expect, it } from "vitest";

import { groupRowsByVendor, listedProducts } from "./productList";

describe("listedProducts", () => {
  it("sort_order のある行だけを、その順に並べる", () => {
    const result = listedProducts([
      { name: "なす", sort_order: 2, price: null },
      { name: "写真だけの行", sort_order: null, price: 300 },
      { name: "トマト", sort_order: 1, price: 200 },
    ]);
    expect(result.names).toEqual(["トマト", "なす"]);
    expect(result.prices).toEqual({ トマト: 200, なす: null });
  });

  it("名前の無い行と、同じ名前の2件目を飛ばす", () => {
    const result = listedProducts([
      { name: "トマト", sort_order: 1, price: 200 },
      { name: null, sort_order: 2, price: 100 },
      { name: "トマト", sort_order: 3, price: 999 },
    ]);
    expect(result.names).toEqual(["トマト"]);
    expect(result.prices).toEqual({ トマト: 200 });
  });

  it("行が無ければ空", () => {
    expect(listedProducts([])).toEqual({ names: [], prices: {} });
  });

  it("constructor のような名前も値段に入る", () => {
    expect(listedProducts([{ name: "constructor", sort_order: 1, price: 50 }]).prices).toEqual({ constructor: 50 });
  });
});

describe("groupRowsByVendor", () => {
  it("vendor_id ごとにまとめ、vendor_id の無い行は飛ばす", () => {
    const rows = [
      { vendor_id: "a", name: "1" },
      { vendor_id: null, name: "x" },
      { vendor_id: "a", name: "2" },
      { vendor_id: "b", name: "3" },
    ];
    const grouped = groupRowsByVendor(rows);
    expect(grouped.get("a")?.map((row) => row.name)).toEqual(["1", "2"]);
    expect(grouped.get("b")?.map((row) => row.name)).toEqual(["3"]);
    expect(grouped.size).toBe(2);
  });
});
