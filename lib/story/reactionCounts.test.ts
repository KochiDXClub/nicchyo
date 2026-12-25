import { describe, it, expect } from "vitest";
import {
  chunkArray,
  mergeReactionCounts,
  parseContentIdsParam,
} from "./reactionCounts";

const ID_A = "11111111-1111-4111-8111-111111111111";
const ID_B = "22222222-2222-4222-8222-222222222222";

describe("parseContentIdsParam", () => {
  it("カンマ区切りのUUIDを配列にする（空白トリム・重複除去）", () => {
    expect(parseContentIdsParam(` ${ID_A}, ${ID_B} ,${ID_A}`)).toEqual([
      ID_A,
      ID_B,
    ]);
  });

  it("UUID形式でないものは除外する", () => {
    expect(
      parseContentIdsParam(`${ID_A},abc,1;DROP TABLE,`)
    ).toEqual([ID_A]);
  });

  it("null や空文字は空配列", () => {
    expect(parseContentIdsParam(null)).toEqual([]);
    expect(parseContentIdsParam("")).toEqual([]);
  });

  it("大文字UUIDは小文字に正規化される", () => {
    expect(parseContentIdsParam(ID_A.toUpperCase())).toEqual([ID_A]);
  });
});

describe("chunkArray", () => {
  it("指定サイズで分割する", () => {
    expect(chunkArray([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("サイズ以下ならそのまま1チャンク", () => {
    expect(chunkArray([1, 2], 30)).toEqual([[1, 2]]);
  });
});

describe("mergeReactionCounts", () => {
  it("複数チャンクの結果をマージする", () => {
    const merged = mergeReactionCounts([{ counts: { [ID_A]: 2 } }, { counts: { [ID_B]: 5 } }]);
    expect(merged).toEqual({ [ID_A]: 2, [ID_B]: 5 });
  });
});
