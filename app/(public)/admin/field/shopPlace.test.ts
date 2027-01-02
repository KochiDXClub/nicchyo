import { expect, it } from "vitest";
import { compareShopPlaces, describeShopPlace, matchesShopPlace } from "./shopPlace";

const addressed = { storeNumber: 7, places: [{ storeNumber: 7, address: "12-1" }] };
const unaddressed = { storeNumber: 12, places: [{ storeNumber: 12, address: null }] };
const fieldOnly = { storeNumber: 3, places: [] };
const none = { storeNumber: null, places: [] };

it("住所番号があれば住所だけを、無ければ店番を添えて示す", () => {
  expect([addressed, unaddressed, fieldOnly, none].map(describeShopPlace)).toEqual(["住所 12-1", "住所未設定（店番 12）", "住所未設定（店番 3）", null]);
});
it("住所番号で探せる。住所がある場所は店番では当たらない", () => {
  expect(matchesShopPlace(addressed, "12")).toBe(true);
  expect(matchesShopPlace(addressed, "１２-1")).toBe(true);
  expect(matchesShopPlace(addressed, "7")).toBe(false);
  expect(matchesShopPlace(unaddressed, "12")).toBe(true);
  expect(matchesShopPlace(none, "12")).toBe(false);
});
it("住所番号の順に並べ、住所の無い場所・場所の無い店舗は後ろにする", () => {
  const second = { storeNumber: 1, places: [{ storeNumber: 1, address: "12-10" }] };
  expect([none, unaddressed, second, fieldOnly, addressed].sort(compareShopPlaces)).toEqual([addressed, second, fieldOnly, unaddressed, none]);
});
it("場所が複数ある店舗は、登録の順によらず、いちばん若い住所番号で並べる", () => {
  const many = { storeNumber: null, places: [{ storeNumber: 1, address: null }, { storeNumber: 2, address: "100" }, { storeNumber: 3, address: "11" }] };
  expect([addressed, many].sort(compareShopPlaces)).toEqual([many, addressed]);
});
