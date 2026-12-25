import { describe, expect, it } from "vitest";
import { LOCALES } from "@/lib/i18n/config";
import { PRESENCE_AREAS } from "./chomePresenceWindow";
import { parseCountEvent, USAGE_FEATURES } from "./countEvents";

describe("parseCountEvent", () => {
  it("4 つの機能の利用（usage）を受け付ける", () => {
    for (const feature of USAGE_FEATURES) {
      expect(parseCountEvent({ kind: "usage", feature })).toEqual({ kind: "usage", feature });
    }
  });

  it("言語の使われ方（locale）を受け付ける", () => {
    for (const locale of LOCALES) {
      for (const switched of [true, false]) {
        expect(parseCountEvent({ kind: "locale", locale, switched })).toEqual({ kind: "locale", locale, switched });
      }
    }
  });

  it("知らない言語・真偽値でない switched・欠けた値は null", () => {
    expect(parseCountEvent({ kind: "locale", locale: "fr", switched: false })).toBeNull();
    expect(parseCountEvent({ kind: "locale", locale: "EN", switched: false })).toBeNull();
    expect(parseCountEvent({ kind: "locale", locale: "en", switched: "true" })).toBeNull();
    expect(parseCountEvent({ kind: "locale", locale: "en", switched: 1 })).toBeNull();
    expect(parseCountEvent({ kind: "locale", locale: "en" })).toBeNull();
    expect(parseCountEvent({ kind: "locale", switched: false })).toBeNull();
  });

  it("locale に余計なキーがあれば null", () => {
    expect(parseCountEvent({ kind: "locale", locale: "en", switched: false, visitorId: "abc" })).toBeNull();
    expect(parseCountEvent({ kind: "locale", locale: "en", switched: false, feature: "map" })).toBeNull();
  });

  it("知らない種類・種類なしは null", () => {
    expect(parseCountEvent({ kind: "pair", feature: "map" })).toBeNull();
    expect(parseCountEvent({ kind: "__proto__", feature: "map" })).toBeNull();
    expect(parseCountEvent({ feature: "map" })).toBeNull();
  });

  it("知らない機能・文字列でない機能は null", () => {
    expect(parseCountEvent({ kind: "usage", feature: "admin" })).toBeNull();
    expect(parseCountEvent({ kind: "usage", feature: "MAP" })).toBeNull();
    expect(parseCountEvent({ kind: "usage", feature: ["map"] })).toBeNull();
    expect(parseCountEvent({ kind: "usage" })).toBeNull();
  });

  it("余計なキーがあれば null（端末の ID や丁目などを紛れ込ませない）", () => {
    expect(parseCountEvent({ kind: "usage", feature: "map", visitorId: "abc" })).toBeNull();
    expect(parseCountEvent({ kind: "usage", feature: "map", area: "1" })).toBeNull();
  });

  it("丁目の区分（chome）だけを受け付け、知らない区分や数値は null", () => {
    for (const area of PRESENCE_AREAS) expect(parseCountEvent({ kind: "chome", area })).toEqual({ kind: "chome", area });
    for (const area of ["8", "0", 3, "三丁目", undefined]) expect(parseCountEvent({ kind: "chome", area })).toBeNull();
  });

  it("chome に緯度・経度・精度・店などが付いていたら丸ごと断る", () => {
    for (const extra of [{ lat: 33.56 }, { lng: 133.53 }, { accuracy: 10 }, { shopId: 1 }, { visitorId: "abc" }]) {
      expect(parseCountEvent({ kind: "chome", area: "3", ...extra })).toBeNull();
    }
  });

  it("オブジェクトでない値は null", () => {
    for (const body of [null, undefined, "usage", 1, true, [], [{ kind: "usage", feature: "map" }]]) {
      expect(parseCountEvent(body)).toBeNull();
    }
  });
});
