import { beforeEach, describe, expect, it } from "vitest";
import { CONTENT_MARKS_MAX, createContentMarks } from "./contentMarks";

const KEY = "nicchyo:test-marks";
const marks = createContentMarks(KEY);

beforeEach(() => window.localStorage.clear());

describe("contentMarks", () => {
  it("覚えた投稿を返し、忘れると消える", () => {
    expect(marks.has("a")).toBe(false);
    marks.remember("a", true);
    marks.remember("b", true);
    expect(marks.has("a")).toBe(true);
    marks.remember("a", false);
    expect(marks.has("a")).toBe(false);
    expect(marks.has("b")).toBe(true);
  });

  it("同じ投稿を 2 回覚えても 1 件", () => {
    marks.remember("a", true);
    marks.remember("a", true);
    marks.remember("a", false);
    expect(marks.has("a")).toBe(false);
  });

  it("上限を超えたら古いものから忘れる", () => {
    for (let i = 0; i <= CONTENT_MARKS_MAX; i += 1) marks.remember(`id-${i}`, true);
    expect(marks.has("id-0")).toBe(false);
    expect(marks.has(`id-${CONTENT_MARKS_MAX}`)).toBe(true);
  });

  it("壊れた値が入っていても、覚えていないものとして扱う", () => {
    window.localStorage.setItem(KEY, "{oops");
    expect(marks.has("a")).toBe(false);
    marks.remember("a", true);
    expect(marks.has("a")).toBe(true);
  });

  it("保存先のキーが違えば、別々に覚える", () => {
    const other = createContentMarks("nicchyo:other-marks");
    marks.remember("a", true);
    expect(other.has("a")).toBe(false);
  });
});
