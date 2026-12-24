// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getR2, IMMUTABLE_CACHE_CONTROL, PRIVATE_CACHE_CONTROL, R2ObjectExistsError, R2Storage, readR2Config } from "./r2.server";

const ENV = {
  R2_ACCOUNT_ID: "acct",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_PUBLIC_BUCKET: "public-media-dev",
  R2_PRIVATE_BUCKET: "private-media-dev",
  R2_PUBLIC_BASE_URL: "https://media-dev.nicchyo.jp/",
};

function storage() {
  const r2 = getR2(ENV);
  if (!r2) throw new Error("config missing");
  return r2;
}

function mockFetch(...responses: Response[]) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => responses.shift() ?? new Response(null, { status: 500 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function requestOf(fetchMock: ReturnType<typeof mockFetch>, index = 0) {
  return fetchMock.mock.calls[index][0] as Request;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readR2Config", () => {
  it("アカウント ID から R2 のエンドポイントを作り、配信 URL の末尾の / を落とす", () => {
    expect(readR2Config(ENV)).toEqual({
      endpoint: "https://acct.r2.cloudflarestorage.com",
      accessKeyId: "key",
      secretAccessKey: "secret",
      buckets: { public: "public-media-dev", private: "private-media-dev" },
      publicBaseUrl: "https://media-dev.nicchyo.jp",
    });
  });

  it("R2_ENDPOINT があればそちらを使う（ローカルの S3 互換ストレージ）", () => {
    expect(readR2Config({ ...ENV, R2_ACCOUNT_ID: undefined, R2_ENDPOINT: "http://127.0.0.1:9000" })?.endpoint).toBe(
      "http://127.0.0.1:9000",
    );
  });

  it("どれか1つでも欠けていれば null（Supabase Storage のまま動かす）", () => {
    for (const name of Object.keys(ENV)) {
      expect(readR2Config({ ...ENV, [name]: "" })).toBeNull();
    }
  });
});

describe("R2Storage", () => {
  it("公開バケットへの保存は1年キャッシュのヘッダーを付け、署名して送る", async () => {
    const fetchMock = mockFetch(new Response(null, { status: 200 }));
    await storage().put("public", "shops/a/store/main-0123abcd.webp", new Uint8Array([1, 2]), { contentType: "image/webp" });
    const request = requestOf(fetchMock);
    expect(request.method).toBe("PUT");
    expect(request.url).toBe("https://acct.r2.cloudflarestorage.com/public-media-dev/shops/a/store/main-0123abcd.webp");
    expect(request.headers.get("Cache-Control")).toBe(IMMUTABLE_CACHE_CONTROL);
    expect(request.headers.get("Content-Type")).toBe("image/webp");
    expect(request.headers.get("Authorization")).toMatch(/^AWS4-HMAC-SHA256 Credential=key\/\d{8}\/auto\/s3\/aws4_request/);
  });

  it("非公開バケットへの保存は共有キャッシュに残さないヘッダーにする", async () => {
    const fetchMock = mockFetch(new Response(null, { status: 200 }));
    await storage().put("private", "stories/a/b", new Uint8Array([1]), { contentType: "image/jpeg" });
    expect(requestOf(fetchMock).url).toContain("/private-media-dev/stories/a/b");
    expect(requestOf(fetchMock).headers.get("Cache-Control")).toBe(PRIVATE_CACHE_CONTROL);
  });

  it("ifNoneMatch では、まだ無いときだけ置く（412 なら R2ObjectExistsError）", async () => {
    const fetchMock = mockFetch(new Response(null, { status: 200 }), new Response(null, { status: 412 }));
    await storage().put("private", "stories/a/b", new Uint8Array([1]), { contentType: "image/webp", ifNoneMatch: true });
    expect(requestOf(fetchMock).headers.get("If-None-Match")).toBe("*");
    await expect(
      storage().put("private", "stories/a/b", new Uint8Array([1]), { contentType: "image/webp", ifNoneMatch: true }),
    ).rejects.toBeInstanceOf(R2ObjectExistsError);
  });

  it("保存に失敗したら例外にする", async () => {
    mockFetch(new Response(null, { status: 403 }));
    await expect(storage().put("public", "a/b", new Uint8Array([1]), { contentType: "image/webp" })).rejects.toThrow("403");
  });

  it("取り出し: 無ければ null、あれば中身と形式を返す", async () => {
    mockFetch(new Response(null, { status: 404 }), new Response("img", { status: 200, headers: { "Content-Type": "image/png" } }));
    const r2 = storage();
    expect(await r2.get("private", "stories/a/missing")).toBeNull();
    const found = await r2.get("private", "stories/a/b");
    expect(found?.contentType).toBe("image/png");
    expect(await found?.body.text()).toBe("img");
  });

  it("削除: もともと無いファイル（404）はエラーにしない", async () => {
    mockFetch(new Response(null, { status: 404 }), new Response(null, { status: 204 }));
    await expect(storage().deleteMany("public", ["a/b", "a/c"])).resolves.toBeUndefined();
  });

  it("一覧: 最終更新時刻も読む", async () => {
    const xml = `<ListBucketResult><Contents><Key>shops/a/x.webp</Key><LastModified>2026-12-21T08:00:00.000Z</LastModified></Contents><IsTruncated>false</IsTruncated></ListBucketResult>`;
    mockFetch(new Response(xml));
    expect(await storage().listObjects("public", "shops/a/")).toEqual([
      { key: "shops/a/x.webp", lastModified: new Date("2026-12-21T08:00:00.000Z") },
    ]);
  });

  it("一覧: 続きがある間たどり、XML の文字参照を戻す", async () => {
    const page1 = `<ListBucketResult><Contents><Key>shops/a/x&amp;y.webp</Key></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>t&amp;1</NextContinuationToken></ListBucketResult>`;
    const page2 = `<ListBucketResult><Contents><Key>shops/a/z.webp</Key></Contents><IsTruncated>false</IsTruncated></ListBucketResult>`;
    const fetchMock = mockFetch(new Response(page1), new Response(page2));
    expect(await storage().list("public", "shops/a/")).toEqual(["shops/a/x&y.webp", "shops/a/z.webp"]);
    const second = new URL(requestOf(fetchMock, 1).url);
    expect(second.searchParams.get("continuation-token")).toBe("t&1");
    expect(second.searchParams.get("prefix")).toBe("shops/a/");
  });

  it("署名付きの読み出し URL: 非公開バケットのキーに有効期間と署名を付ける（通信はしない）", async () => {
    const fetchMock = mockFetch();
    const url = new URL(await storage().presignGet("private", "inquiries/a/b.webp", 300));
    expect(`${url.origin}${url.pathname}`).toBe("https://acct.r2.cloudflarestorage.com/private-media-dev/inquiries/a/b.webp");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get("X-Amz-Credential")).toContain("key/");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("キーに空の区切りや .. があれば送らない", async () => {
    const fetchMock = mockFetch();
    const r2 = storage();
    await expect(r2.get("public", "../secret")).rejects.toThrow("invalid object key");
    await expect(r2.get("public", "a//b")).rejects.toThrow("invalid object key");
    await expect(r2.get("public", "/a")).rejects.toThrow("invalid object key");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("配信 URL とキーを行き来できる。別のホストの URL は null", () => {
    const r2 = storage();
    const url = r2.publicUrl("shops/a/store/main 1.webp");
    expect(url).toBe("https://media-dev.nicchyo.jp/shops/a/store/main%201.webp");
    expect(r2.publicKeyFromUrl(url)).toBe("shops/a/store/main 1.webp");
    expect(r2.publicKeyFromUrl("https://evil.example/shops/a/b.webp")).toBeNull();
    expect(r2.publicKeyFromUrl("not a url")).toBeNull();
  });

  it("配信 URL にパスがある場合も、その下だけをキーとして扱う", () => {
    const r2 = new R2Storage({ ...readR2Config(ENV)!, publicBaseUrl: "http://127.0.0.1:9000/public-media-dev" });
    expect(r2.publicKeyFromUrl("http://127.0.0.1:9000/public-media-dev/shops/a/b.webp")).toBe("shops/a/b.webp");
    expect(r2.publicKeyFromUrl("http://127.0.0.1:9000/private-media-dev/stories/a/b")).toBeNull();
  });
});
