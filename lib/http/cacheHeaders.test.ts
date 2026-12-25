import { describe, expect, it } from "vitest";
import { publicCacheHeaders, noCacheHeaders, noStoreHeaders, privateNoStoreHeaders } from "./cacheHeaders";

describe("publicCacheHeaders", () => {
  it("CDN の秒数だけでも作れる", () => {
    expect(publicCacheHeaders({ sMaxAgeSeconds: 60 })).toEqual({ "Cache-Control": "public, s-maxage=60" });
  });

  it("ブラウザの秒数と、更新しながら返す秒数も足せる", () => {
    expect(
      publicCacheHeaders({ maxAgeSeconds: 60, sMaxAgeSeconds: 300, staleWhileRevalidateSeconds: 3600 })
    ).toEqual({ "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" });
  });
});

it("ホーム集計の有効期限に CDN 専用の秒数を追加しない", () => {
  expect(publicCacheHeaders({ maxAgeSeconds: 3600, staleWhileRevalidateSeconds: 86400 }))
    .toEqual({ "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" });
});

it("再検証と保存禁止、本人向けの保存禁止を区別する", () => {
  expect(noCacheHeaders()).toEqual({ "Cache-Control": "no-cache" });
  expect(noStoreHeaders()).toEqual({ "Cache-Control": "no-store" });
  expect(privateNoStoreHeaders()).toEqual({ "Cache-Control": "private, no-store" });
});
