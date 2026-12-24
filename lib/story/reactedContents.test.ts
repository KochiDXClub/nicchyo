import { beforeEach, describe, expect, it } from "vitest";
import { hasReacted, REACTED_CONTENTS_MAX, rememberReacted } from "./reactedContents";

beforeEach(() => window.localStorage.clear());

describe("reactedContents", () => {
  it("押した投稿を覚え、外すと忘れる", () => {
    expect(hasReacted("a")).toBe(false);
    rememberReacted("a", true);
    rememberReacted("b", true);
    expect(hasReacted("a")).toBe(true);
    rememberReacted("a", false);
    expect(hasReacted("a")).toBe(false);
    expect(hasReacted("b")).toBe(true);
  });

  it("同じ投稿を 2 回覚えても 1 件", () => {
    rememberReacted("a", true);
    rememberReacted("a", true);
    rememberReacted("a", false);
    expect(hasReacted("a")).toBe(false);
  });

  it("上限を超えたら古いものから忘れる", () => {
    for (let i = 0; i <= REACTED_CONTENTS_MAX; i += 1) rememberReacted(`id-${i}`, true);
    expect(hasReacted("id-0")).toBe(false);
    expect(hasReacted(`id-${REACTED_CONTENTS_MAX}`)).toBe(true);
  });

  it("壊れた値が入っていても、押していないものとして扱う", () => {
    window.localStorage.setItem("nicchyo:reacted-contents", "{oops");
    expect(hasReacted("a")).toBe(false);
    rememberReacted("a", true);
    expect(hasReacted("a")).toBe(true);
  });
});
