import { describe, expect, it } from "vitest";
import { clientErrorFingerprint, parseClientError } from "./clientError";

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
      stack: null,
      breadcrumbs: [],
      env: { browser: null, viewport: null, locale: null },
    });
  });

  it("トークン入りのパス(/claim /join)は載せない", () => {
    expect(parseClientError({ kind: "error", message: "x", path: "/en/claim/secret-token" })?.path).toBeNull();
    expect(parseClientError({ kind: "error", message: "x", path: "/join/abc" })?.path).toBeNull();
  });

  it("メールと長い数字を伏せ、スタックは数行・クエリなしにする", () => {
    const r = parseClientError({
      kind: "error",
      message: "failed for taro@example.com tel 090-1234-5678",
      stack: Array.from({ length: 20 }, (_, i) => `at f${i} (https://x.test/a.js?v=1:1:1)`).join("\n"),
    });
    expect(r?.message).toBe("failed for [email] tel [number]");
    expect(r?.stack?.split("\n")).toHaveLength(8);
    expect(r?.stack).not.toContain("?v=1");
  });

  it("直前の操作は種類・部品の説明・パスだけ（最大10件、トークン入りパスは落とす）", () => {
    const crumbs = Array.from({ length: 15 }, (_, i) => ({
      type: "click",
      target: `button aria-label=ボタン${i}`,
      path: "/map?q=secret",
    }));
    crumbs.push({ type: "nav", target: "ignored", path: "/join/abc" } as never);
    const r = parseClientError({ kind: "error", message: "x", breadcrumbs: [...crumbs, { type: "bad" }] });
    expect(r?.breadcrumbs).toHaveLength(10);
    expect(r?.breadcrumbs.at(-1)).toEqual({ type: "nav", target: null, path: null });
    expect(r?.breadcrumbs[0]).toMatchObject({ type: "click", path: "/map" });
  });

  it("env は決まった値だけ受ける", () => {
    const r = parseClientError({
      kind: "error",
      message: "x",
      env: { browser: "Chrome<script>", viewport: "xl", locale: "ja" },
    });
    expect(r?.env).toEqual({ browser: "Chromescript", viewport: null, locale: "ja" });
  });

  it("形が違えば null", () => {
    expect(parseClientError(null)).toBeNull();
    expect(parseClientError({ kind: "other", message: "x" })).toBeNull();
    expect(parseClientError({ kind: "error", message: " " })).toBeNull();
    expect(parseClientError({ kind: "error" })).toBeNull();
  });

  it("長いメッセージは切り詰め、不正な行列は null", () => {
    const r = parseClientError({ kind: "unhandledrejection", message: "a".repeat(1000), line: -1, column: "3" });
    expect(r?.message).toHaveLength(500);
    expect(r?.line).toBeNull();
    expect(r?.column).toBeNull();
  });
});

describe("clientErrorFingerprint", () => {
  const base = { kind: "error", source: "a.js", line: 1, column: 2 };
  it("数字だけ違うメッセージは同じエラーとして扱う", () => {
    const a = parseClientError({ ...base, message: "Item 12 missing" })!;
    const b = parseClientError({ ...base, message: "Item 7 missing" })!;
    expect(clientErrorFingerprint(a)).toBe(clientErrorFingerprint(b));
  });
  it("ファイル・行が違えば別のエラー", () => {
    const a = parseClientError({ ...base, message: "x" })!;
    const b = parseClientError({ ...base, line: 9, message: "x" })!;
    expect(clientErrorFingerprint(a)).not.toBe(clientErrorFingerprint(b));
  });
});
