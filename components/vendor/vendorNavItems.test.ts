import { describe, expect, it } from "vitest";
import { hasVendorSubPanel, requiredPermissionForPath, visibleVendorNavItems } from "./vendorNavItems";

describe("requiredPermissionForPath", () => {
  it("導線のある画面は、導線に付けた権限（下の階層も同じ）", () => {
    expect(requiredPermissionForPath("/vendor/inquiries")).toBe("inquiries");
    expect(requiredPermissionForPath("/vendor/inquiries/new")).toBe("inquiries");
    expect(requiredPermissionForPath("/vendor/posts")).toBe("post");
    expect(requiredPermissionForPath("/vendor/analytics")).toBe("analytics");
    expect(requiredPermissionForPath("/vendor/store")).toBe("store_edit");
  });

  it("導線のないマイ店舗の店舗情報まわりの画面は store_edit", () => {
    expect(requiredPermissionForPath("/my-shop/schedule")).toBe("store_edit");
    expect(requiredPermissionForPath("/vendor/store")).toBe("store_edit");
  });

  it("権限の要らない画面（ホーム・使い方・メンバー管理・アカウント設定）や、名前が似ているだけの画面は undefined", () => {
    for (const path of ["/my-shop", "/vendor/help", "/vendor/members", "/vendor/account", "/vendor/storefront", "/vendor/postscript", null]) {
      expect(requiredPermissionForPath(path)).toBeUndefined();
    }
  });
});

describe("visibleVendorNavItems", () => {
  it("権限のある導線と、権限の要らない導線だけを返す", () => {
    const labels = visibleVendorNavItems((key) => key === "analytics").map((item) => item.label);
    expect(labels).toContain("お店の分析");
    expect(labels).toContain("アカウント設定");
    // メンバー一覧は誰でも見られるので、メンバーの管理の権限がなくても出す
    expect(labels).toContain("メンバー管理");
    expect(labels).not.toContain("近況を出す");
  });
});

describe("hasVendorSubPanel（PC のサブ一覧を出すか）", () => {
  const all = () => true;

  it("メインに2件以上ある画面ではサブ一覧を出す", () => {
    expect(hasVendorSubPanel("/vendor/posts", all)).toBe(true);
    expect(hasVendorSubPanel("/vendor/help", all)).toBe(true);
  });

  it("ホーム（マイ店舗）や、導線に無い画面ではサブ一覧を出さない", () => {
    expect(hasVendorSubPanel("/my-shop", all)).toBe(false);
    expect(hasVendorSubPanel("/my-shop/schedule", all)).toBe(false);
    expect(hasVendorSubPanel(null, all)).toBe(false);
  });

  it("権限で見えなくなった項目は数えない", () => {
    // 権限が posts だけのとき、メイン（お店のこと）は1件しか見えないので出さない
    expect(hasVendorSubPanel("/vendor/posts", (key) => key === "post")).toBe(false);
  });
});
