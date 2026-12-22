import { describe, expect, it } from "vitest";
import { isPresenceWindow } from "./chomePresenceWindow";

describe("isPresenceWindow", () => {
  it("日曜の 5 時から 16 時の手前まで（日本時間）だけ true", () => {
    expect(isPresenceWindow(new Date("2026-12-20T04:59:59+09:00"))).toBe(false);
    expect(isPresenceWindow(new Date("2026-12-20T05:00:00+09:00"))).toBe(true);
    expect(isPresenceWindow(new Date("2026-12-20T15:59:59+09:00"))).toBe(true);
    expect(isPresenceWindow(new Date("2026-12-20T16:00:00+09:00"))).toBe(false);
  });

  it("日曜以外は false。UTC ではまだ日曜の、日本時間の月曜も false", () => {
    expect(isPresenceWindow(new Date("2026-12-19T10:00:00+09:00"))).toBe(false);
    expect(isPresenceWindow(new Date("2026-12-20T21:00:00Z"))).toBe(false); // 月曜 6 時 JST
  });
});
