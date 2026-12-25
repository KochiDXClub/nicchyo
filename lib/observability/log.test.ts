// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRecentEvents, logEvent, resetRecentEventsForTest, sanitizeFields } from "./log";

beforeEach(() => {
  resetRecentEventsForTest();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("sanitizeFields", () => {
  it("秘密らしい名前のフィールドは値を伏せる", () => {
    expect(
      sanitizeFields({ apiKey: "sk-1", accessToken: "t", Authorization: "Bearer x", userId: "u1" })
    ).toEqual({ apiKey: "[redacted]", accessToken: "[redacted]", Authorization: "[redacted]", userId: "u1" });
  });

  it("Error は name と message だけ（スタックは載せない）", () => {
    const out = sanitizeFields({ error: new TypeError("bad") });
    expect(out.error).toBe("TypeError: bad");
  });

  it("message を持つ素のオブジェクトは message だけ、それ以外は [object]", () => {
    expect(sanitizeFields({ a: { message: "m", url: "https://secret" }, b: { x: 1 } })).toEqual({
      a: "m",
      b: "[object]",
    });
  });

  it("長い文字列は切り詰める", () => {
    expect((sanitizeFields({ s: "x".repeat(1000) }).s as string).length).toBe(300);
  });
});

describe("logEvent", () => {
  it("JSON 1行で出し、warn/error は直近一覧と回数に残る", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    logEvent("warn", "map.shop_data_cache_bypass", { error: new Error("down") });
    logEvent("warn", "map.shop_data_cache_bypass");

    expect(JSON.parse(String(warn.mock.calls[0][0]))).toMatchObject({
      level: "warn",
      event: "map.shop_data_cache_bypass",
      error: "Error: down",
    });
    const summary = getRecentEvents();
    expect(summary.counts["map.shop_data_cache_bypass"]).toBe(2);
    expect(summary.recent).toHaveLength(2);
    expect(summary.recent[0].fields).toEqual({});
  });

  it("security.* は回数だけ数え、直近一覧には入れない", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let i = 0; i < 60; i++) logEvent("warn", "security.admin_api_unauthenticated");
    logEvent("error", "map.route_fetch_failed");
    const summary = getRecentEvents();
    expect(summary.counts["security.admin_api_unauthenticated"]).toBe(60);
    expect(summary.recent.map((r) => r.event)).toEqual(["map.route_fetch_failed"]);
  });

  it("呼び出し側のフィールドが level/event を上書きできない", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    logEvent("warn", "a.b", { level: "info", event: "x", ts: "t" });
    expect(JSON.parse(String(warn.mock.calls[0][0]))).toMatchObject({ level: "warn", event: "a.b" });
  });

  it("info は直近一覧に残さない", () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    logEvent("info", "x.y");
    expect(getRecentEvents().recent).toHaveLength(0);
  });

  it("直近一覧は 50 件まで（領域が複数あるとき）", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 60; i++) logEvent("error", `d${i % 5}.y`, { i });
    const { recent } = getRecentEvents();
    expect(recent).toHaveLength(50);
    expect(recent[0].fields.i).toBe(59);
  });

  it("1つの領域は 15 件まで。client.* を大量に送られても map.* が残る", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    logEvent("warn", "map.route_fetch_failed");
    for (let i = 0; i < 100; i++) logEvent("warn", "client.error", { i });
    const events = getRecentEvents().recent.map((r) => r.event);
    expect(events.filter((e) => e === "client.error")).toHaveLength(15);
    expect(events).toContain("map.route_fetch_failed");
    expect(getRecentEvents().counts["client.error"]).toBe(100);
  });
});
