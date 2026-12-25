import { describe, expect, it } from "vitest";
import { privateMediaKeys, publicMediaKeys } from "./keys";

const VENDOR = "dbfa9642-1797-4388-9474-1c0676dca15c";
const PRODUCT = "7727c150-7f74-4764-8c9a-dd0b695549ad";

describe("publicMediaKeys", () => {
  it("店舗写真は shops/{店舗}/store/ に版付きで置く", () => {
    expect(publicMediaKeys.storeImage(VENDOR, "main", "a1b2c3d4e5f6", "jpeg")).toBe(
      `shops/${VENDOR}/store/main-a1b2c3d4e5f6.jpg`,
    );
    expect(publicMediaKeys.storeImage(VENDOR, "thumb", "A1B2C3D4", "webp")).toBe(`shops/${VENDOR}/store/thumb-a1b2c3d4.webp`);
  });

  it("商品写真・アイコン・イベント画像のキー", () => {
    expect(publicMediaKeys.productImage(VENDOR, PRODUCT, "0123456789ab", "webp")).toBe(
      `shops/${VENDOR}/products/${PRODUCT}-0123456789ab.webp`,
    );
    expect(publicMediaKeys.avatar(VENDOR, "0123456789ab", "png")).toBe(`avatars/${VENDOR}/0123456789ab.png`);
    expect(publicMediaKeys.eventImage(2026, PRODUCT, "webp")).toBe(`events/2026/${PRODUCT}.webp`);
    expect(publicMediaKeys.shopPrefix(VENDOR)).toBe(`shops/${VENDOR}/`);
    expect(publicMediaKeys.productPrefix(VENDOR, VENDOR)).toBe(`shops/${VENDOR}/products/${VENDOR}-`);
    expect(() => publicMediaKeys.productPrefix(VENDOR, "p1")).toThrow();
  });

  it("ID・版・拡張子が想定外ならキーを作らない（別の店舗のフォルダへ書かせない）", () => {
    expect(() => publicMediaKeys.storeImage("../other", "main", "a1b2c3d4", "webp")).toThrow();
    expect(() => publicMediaKeys.storeImage(VENDOR, "main", "../x", "webp")).toThrow();
    expect(() => publicMediaKeys.storeImage(VENDOR, "main", "a1b2c3d4", "svg")).toThrow();
    expect(() => publicMediaKeys.eventImage(1999, PRODUCT, "webp")).toThrow();
  });
});

describe("privateMediaKeys", () => {
  it("問い合わせ画像・近況写真・一時置き場のキー", () => {
    expect(privateMediaKeys.inquiryImage(VENDOR, PRODUCT, "jpg")).toBe(`inquiries/${VENDOR}/${PRODUCT}.jpg`);
    expect(privateMediaKeys.storyImage(VENDOR, PRODUCT)).toBe(`stories/${VENDOR}/${PRODUCT}`);
    expect(privateMediaKeys.pending(PRODUCT)).toBe(`pending/${PRODUCT}`);
  });
});
