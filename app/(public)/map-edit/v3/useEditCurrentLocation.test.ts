import { describe, expect, it } from "vitest";
import { currentLocationErrorMessage } from "./useEditCurrentLocation";

describe("currentLocationErrorMessage", () => {
  it("拒否・取得失敗・非対応で文言を分ける", () => {
    expect(currentLocationErrorMessage(1)).toContain("許可されていません");
    expect(currentLocationErrorMessage(2)).toContain("取得できませんでした");
    expect(currentLocationErrorMessage(3)).toContain("取得できませんでした");
    expect(currentLocationErrorMessage(null)).toContain("この端末では");
  });
});
