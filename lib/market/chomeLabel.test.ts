import { describe, expect, it } from "vitest";
import { chomeLabelFor } from "./chomeLabel";

describe("chomeLabelFor", () => {
  it("日本語のときは入れた名前のまま返す", () => {
    expect(chomeLabelFor("三丁目", "ja")).toBe("三丁目");
  });

  it("英語では「一丁目」「1丁目」を Block 番号にする", () => {
    expect(chomeLabelFor("一丁目", "en")).toBe("Block 1");
    expect(chomeLabelFor("七丁目", "en")).toBe("Block 7");
    expect(chomeLabelFor("3丁目", "en")).toBe("Block 3");
  });

  it("形が違う名前は、入れた文字列のまま返す", () => {
    expect(chomeLabelFor("A区", "en")).toBe("A区");
  });
});
