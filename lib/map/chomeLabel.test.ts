import { describe, expect, it } from "vitest";
import { chomeLabelOfLocation, chomeNumberOf, matchChomeLabel, orderedChomeLabels, toChomeLabel } from "./chomeLabel";

describe("toChomeLabel", () => {
  it("前後の空白を除いた名前を返す。空なら undefined", () => {
    expect(toChomeLabel(" 三丁目 ")).toBe("三丁目");
    expect(toChomeLabel("")).toBeUndefined();
    expect(toChomeLabel("   ")).toBeUndefined();
    expect(toChomeLabel(null)).toBeUndefined();
  });

  it("固定の一覧に無い名前もそのまま返す（市ごとの丁目が正本）", () => {
    expect(toChomeLabel("A区")).toBe("A区");
  });
});

describe("chomeNumberOf", () => {
  it("漢数字・算用数字・全角の丁目から数を読む", () => {
    expect(["一丁目", "1丁目", "１", "七", "十", "二十三丁目"].map(chomeNumberOf)).toEqual([1, 1, 1, 7, 10, 23]);
  });

  it("読めない名前は null", () => {
    expect(chomeNumberOf("A区")).toBeNull();
    expect(chomeNumberOf("")).toBeNull();
  });
});

describe("matchChomeLabel", () => {
  const labels = ["六丁目", "七丁目", "一丁目", "十丁目"];

  it("入力を市の丁目の名前に合わせる", () => {
    expect(["六丁目", "6", "６", "六", "1丁目", "十"].map((v) => matchChomeLabel(v, labels))).toEqual([
      "六丁目",
      "六丁目",
      "六丁目",
      "六丁目",
      "一丁目",
      "十丁目",
    ]);
  });

  it("市の丁目に無い数字や名前は null（推測しない）", () => {
    expect(matchChomeLabel("8丁目", labels)).toBeNull();
    expect(matchChomeLabel("", labels)).toBeNull();
  });
});

describe("chomeLabelOfLocation", () => {
  const labels = new Map([
    ["area-1", "二丁目"],
    ["area-x", "A区"],
  ]);

  it("area_id が指す丁目の名前を優先する", () => {
    expect(chomeLabelOfLocation({ area_id: "area-1", district: "三丁目" }, labels)).toBe("二丁目");
  });

  it("area_id が無ければ district の表記を使う", () => {
    expect(chomeLabelOfLocation({ area_id: null, district: "三丁目" }, labels)).toBe("三丁目");
  });

  it("area_id の指す先が無いときは district を使う", () => {
    expect(chomeLabelOfLocation({ area_id: "missing", district: "四丁目" }, labels)).toBe("四丁目");
  });

  it("市の丁目が丁目の名前でなくても、そのまま表示する（固定の一覧で捨てない）", () => {
    expect(chomeLabelOfLocation({ area_id: "area-x", district: "一丁目" }, labels)).toBe("A区");
  });
});

describe("orderedChomeLabels", () => {
  it("並び順どおりに、重複を除いた丁目の名前を返す", () => {
    expect(
      orderedChomeLabels([
        { label: "一丁目", sortOrder: 7 },
        { label: "六丁目", sortOrder: 1 },
        { label: "六丁目", sortOrder: 1 },
        { label: "A区", sortOrder: 8 },
      ])
    ).toEqual(["六丁目", "一丁目", "A区"]);
  });
});
