import { describe, expect, it } from "vitest";
import { oauthDestination } from "./oauthRedirect";

describe("oauthDestination", () => {
  it("ロールごとに自分の画面へ送る", () => {
    expect(oauthDestination("admin", null)).toBe("/admin/dashboard");
    expect(oauthDestination("moderator", null)).toBe("/moderator");
    expect(oauthDestination("city_official", null)).toBe("/city");
    expect(oauthDestination("vendor", null)).toBe("/my-shop");
    expect(oauthDestination("general_user", null)).toBe("/map");
    expect(oauthDestination(null, null)).toBe("/map");
  });

  it("招待・引き継ぎの戻り先があればロールより優先する", () => {
    expect(oauthDestination("admin", "/join/abc")).toBe("/join/abc");
  });
});
