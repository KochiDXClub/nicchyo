import { describe, expect, it } from "vitest";
import { parseShopMarkerLink } from "./shopLocation";

const id = "11111111-1111-4111-8111-111111111111";

describe("parseShopMarkerLink", () => {
  it("マーカーの id を受け取る", () => {
    expect(parseShopMarkerLink({ markerId: id })).toEqual({ ok: true, value: { markerId: id } });
  });

  it("空・未指定は紐づけを外す（null）", () => {
    expect(parseShopMarkerLink({ markerId: null })).toEqual({ ok: true, value: { markerId: null } });
    expect(parseShopMarkerLink({})).toEqual({ ok: true, value: { markerId: null } });
    expect(parseShopMarkerLink({ markerId: "" })).toEqual({ ok: true, value: { markerId: null } });
  });

  it("UUID でない値は断る（番号や座標は受け取らない）", () => {
    expect(parseShopMarkerLink({ markerId: "su299" })).toMatchObject({ ok: false });
    expect(parseShopMarkerLink({ markerId: 12 })).toMatchObject({ ok: false });
    expect(parseShopMarkerLink(null)).toMatchObject({ ok: false });
  });
});
