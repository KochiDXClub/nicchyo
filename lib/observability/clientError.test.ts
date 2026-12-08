import { describe, expect, it } from "vitest";
import { parseClientError } from "./clientError";

describe("parseClientError", () => {
  it("正しい報告を整形する（URL のクエリ・ハッシュとファイルのパスを外す）", () => {
    expect(
      parseClientError({
        kind: "error",
        message: "Failed to load https://x.test/tile.pbf?token=abc#h",
        source: "https://x.test/_next/static/chunks/map-123.js?v=1",
        line: 10,
        column: 5,
        path: "/map?q=山田太郎&shop=1",
      })
    ).toEqual({
      kind: "error",
      message: "Failed to load https://x.test/tile.pbf",
      source: "map-123.js",
      line: 10,
      column: 5,
      path: "/map",
    });
  });

  it("トークン入りのパス(/claim /join)は載せない", () => {
    expect(parseClientError({ kind: "error", message: "x", path: "/en/claim/secret-token" })?.path).toBeNull();
    expect(parseClientError({ kind: "error", message: "x", path: "/join/abc" })?.path).toBeNull();
  });

  it("形が違えば null", () => {
    expect(parseClientError(null)).toBeNull();
    expect(parseClientError({ kind: "other", message: "x" })).toBeNull();
    expect(parseClientError({ kind: "error", message: " " })).toBeNull();
    expect(parseClientError({ kind: "error" })).toBeNull();
  });

  it("長いメッセージは切り詰め、不正な行列は null", () => {
    const r = parseClientError({ kind: "unhandledrejection", message: "a".repeat(1000), line: -1, column: "3" });
    expect(r?.message).toHaveLength(300);
    expect(r?.line).toBeNull();
    expect(r?.column).toBeNull();
  });
});
