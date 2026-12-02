import { describe, expect, it } from "vitest";
import { isKnownChomeLabel, parseChomeLabelInput, toKnownChomeLabel } from "./chomeLabel";

describe("toKnownChomeLabel", () => {
  it("保存されている表記はそのまま返す", () => {
    expect(toKnownChomeLabel("三丁目")).toBe("三丁目");
  });

  it("完全一致しないものは丁目なし（undefined）", () => {
    expect(toKnownChomeLabel("3")).toBeUndefined();
    expect(toKnownChomeLabel("3丁目")).toBeUndefined();
    expect(toKnownChomeLabel("東一丁目")).toBeUndefined();
    expect(toKnownChomeLabel(null)).toBeUndefined();
    expect(toKnownChomeLabel("")).toBeUndefined();
  });

  it("isKnownChomeLabel は文字列以外を弾く", () => {
    expect(isKnownChomeLabel(3)).toBe(false);
    expect(isKnownChomeLabel("七丁目")).toBe(true);
  });
});

describe("parseChomeLabelInput", () => {
  it("数字・漢数字・丁目付きの入力を丁目の表記にする", () => {
    expect(["一丁目", "1丁目", "１", "1", "七", "7"].map(parseChomeLabelInput)).toEqual([
      "一丁目", "一丁目", "一丁目", "一丁目", "七丁目", "七丁目",
    ]);
  });

  it("読めない入力は null", () => {
    expect(parseChomeLabelInput("8丁目")).toBeNull();
    expect(parseChomeLabelInput("")).toBeNull();
  });
});
