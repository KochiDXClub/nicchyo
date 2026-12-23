import { describe, expect, it } from "vitest";
import { isPublicMediaUrl } from "./publicUrl";

describe("isPublicMediaUrl", () => {
  const base = "https://media.nicchyo.jp";

  it("配信 URL の下で、prefix で始まるものだけ true", () => {
    expect(isPublicMediaUrl(`${base}/shops/a/b.webp`, "shops/", base)).toBe(true);
    expect(isPublicMediaUrl(`${base}/avatars/a/b.webp`, "shops/", base)).toBe(false);
    expect(isPublicMediaUrl(`${base}/avatars/a/b.webp`, "", base)).toBe(true);
  });

  it("別のホスト・似たホスト・http・URL でないものは false", () => {
    expect(isPublicMediaUrl("https://evil.example/shops/a.webp", "shops/", base)).toBe(false);
    expect(isPublicMediaUrl("https://media.nicchyo.jp.evil.example/shops/a.webp", "shops/", base)).toBe(false);
    expect(isPublicMediaUrl("http://media.nicchyo.jp/shops/a.webp", "shops/", base)).toBe(false);
    expect(isPublicMediaUrl("not a url", "", base)).toBe(false);
  });

  it("配信 URL が未設定なら常に false（ブラウザでも false）", () => {
    expect(isPublicMediaUrl(`${base}/shops/a.webp`, "shops/", undefined)).toBe(false);
    expect(isPublicMediaUrl(`${base}/shops/a.webp`, "shops/", " ")).toBe(false);
  });

  it("配信 URL にパスがあれば、その下だけ", () => {
    const withPath = "https://cdn.example/public-media/";
    expect(isPublicMediaUrl("https://cdn.example/public-media/shops/a.webp", "shops/", withPath)).toBe(true);
    expect(isPublicMediaUrl("https://cdn.example/other/shops/a.webp", "shops/", withPath)).toBe(false);
  });
});
