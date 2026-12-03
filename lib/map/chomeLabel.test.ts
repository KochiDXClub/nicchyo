import { describe, expect, it } from "vitest";
import { chomeLabelOfLocation, isKnownChomeLabel, parseChomeLabelInput, toKnownChomeLabel } from "./chomeLabel";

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

describe("chomeLabelOfLocation", () => {
  const labels = new Map([["area-1", "二丁目"], ["area-x", "くわしくない丁目"]]);

  it("area_id が指す丁目の表記を使う（district より優先）", () => {
    expect(chomeLabelOfLocation({ area_id: "area-1", district: "三丁目" }, labels)).toBe("二丁目");
  });

  it("area_id が無ければ district の表記を使う", () => {
    expect(chomeLabelOfLocation({ area_id: null, district: "三丁目" }, labels)).toBe("三丁目");
  });

  it("area_id の指す先が無いときは district を使う", () => {
    expect(chomeLabelOfLocation({ area_id: "missing", district: "四丁目" }, labels)).toBe("四丁目");
  });

  it("市の丁目が丁目の表記でないときは丁目なし（既存の方針どおり）", () => {
    expect(chomeLabelOfLocation({ area_id: "area-x", district: "一丁目" }, labels)).toBeUndefined();
  });
});
