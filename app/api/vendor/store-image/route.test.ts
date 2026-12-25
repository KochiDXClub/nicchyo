// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const VENDOR = "00000000-0000-4000-8000-00000000000c";
const upload = vi.fn();
const list = vi.fn();
const remove = vi.fn();
const vendorUpdates: Record<string, unknown>[] = [];
let vendorRow: { shop_image_url: string | null; shop_image_kind: string | null } | null;
let updatedRows: { id: string }[];
let authResult: unknown;

vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/vendor/shopContext.server", () => ({ requireVendorContext: async () => authResult }));
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => upload(...args),
        list: (...args: unknown[]) => list(...args),
        remove: (...args: unknown[]) => remove(...args),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/vendor-images/${path}` } }),
      }),
    },
  }),
}));

/** R2 の代わり。null のあいだは Supabase Storage の処理を通る */
const r2Objects = new Map<string, { bytes: Uint8Array; contentType: string; lastModified: Date }>();
const R2_BASE = "https://media.nicchyo.jp";
const fakeR2 = {
  put: vi.fn(async (_bucket: string, key: string, bytes: Uint8Array, options: { contentType: string }) => {
    r2Objects.set(key, { bytes, contentType: options.contentType, lastModified: new Date() });
  }),
  get: vi.fn(async (_bucket: string, key: string) => {
    const object = r2Objects.get(key);
    return object ? { body: new Blob([new Uint8Array(object.bytes)]), contentType: object.contentType } : null;
  }),
  listObjects: vi.fn(async (_bucket: string, prefix: string) =>
    [...r2Objects.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, o]) => ({ key, lastModified: o.lastModified })),
  ),
  deleteMany: vi.fn(async (_bucket: string, keys: string[]) => keys.forEach((key) => r2Objects.delete(key))),
  publicUrl: (key: string) => `${R2_BASE}/${key}`,
  publicKeyFromUrl: (url: string) => (url.startsWith(`${R2_BASE}/`) ? url.slice(R2_BASE.length + 1) : null),
};
let r2: typeof fakeR2 | null = null;
vi.mock("@/lib/objectStorage/r2.server", () => ({ getR2: () => r2 }));

import { DELETE, POST } from "./route";

const SUPABASE_MAIN = `https://x.supabase.co/storage/v1/object/public/vendor-images/${VENDOR}/store-main.webp`;
const OTHER_SUPABASE_MAIN = `https://x.supabase.co/storage/v1/object/public/vendor-images/${VENDOR}/store-main.jpg`;

const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#33aa66" } }).png().toBuffer();

async function post(fields: { vendorId?: string; main?: Buffer; thumb?: Buffer; kind?: string; sourceUrl?: string }) {
  const form = new FormData();
  if (fields.vendorId !== undefined) form.append("vendorId", fields.vendorId);
  if (fields.sourceUrl !== undefined) form.append("sourceUrl", fields.sourceUrl);
  if (fields.main) form.append("main", new Blob([new Uint8Array(fields.main)]), "main.png");
  if (fields.thumb) form.append("thumb", new Blob([new Uint8Array(fields.thumb)]), "thumb.png");
  if (fields.kind) form.append("kind", fields.kind);
  // テストの Request は content-length を付けないので、ブラウザと同じく付ける
  const body = new Response(form);
  const bytes = await body.arrayBuffer();
  return POST(
    new Request("https://nicchyo.example/api/vendor/store-image", {
      method: "POST",
      body: bytes,
      headers: { "content-type": body.headers.get("content-type")!, "content-length": String(bytes.byteLength) },
    }),
  );
}

const del = (body: unknown) =>
  DELETE(new Request("https://nicchyo.example/api/vendor/store-image", { method: "DELETE", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  r2 = null;
  r2Objects.clear();
  vendorUpdates.length = 0;
  vendorRow = { shop_image_url: null, shop_image_kind: "normal" };
  updatedRows = [{ id: VENDOR }];
  upload.mockResolvedValue({ error: null });
  list.mockResolvedValue({ data: [] });
  remove.mockResolvedValue({ error: null });
  const supabase = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: vendorRow, error: null }) }) }),
      update: (values: Record<string, unknown>) => {
        vendorUpdates.push(values);
        return { eq: () => ({ select: async () => ({ data: updatedRows, error: null }) }) };
      },
    }),
  };
  authResult = { ok: true, user: { id: "user-1" }, vendorId: VENDOR, supabase };
});

describe("POST /api/vendor/store-image", () => {
  it("ログインしていなければ、その応答をそのまま返す", async () => {
    authResult = { ok: false, response: new Response(null, { status: 401 }) };
    expect((await post({ vendorId: VENDOR, main: await photo(10, 10), thumb: await photo(4, 4) })).status).toBe(401);
    expect(upload).not.toHaveBeenCalled();
  });

  it("ログイン中の店舗と違う店舗の写真は断る（403）", async () => {
    const res = await post({ vendorId: "00000000-0000-4000-8000-0000000000ff", main: await photo(10, 10), thumb: await photo(4, 4) });
    expect(res.status).toBe(403);
    expect(upload).not.toHaveBeenCalled();
    expect(vendorUpdates).toHaveLength(0);
  });

  it("R2 が無ければ Supabase の store-main.webp に WebP で置き、本人の権限で URL を保存する", async () => {
    const res = await post({ vendorId: VENDOR, main: await photo(900, 600), thumb: await photo(120, 80) });

    expect(res.status).toBe(200);
    expect(upload.mock.calls.map((c) => c[0])).toEqual([`${VENDOR}/store-main.webp`, `${VENDOR}/store-thumb.webp`]);
    const body = (await res.json()) as { url: string; kind: string };
    expect(body.url).toMatch(new RegExp(`/vendor-images/${VENDOR}/store-main\\.webp\\?v=\\d+$`));
    expect(body.kind).toBe("normal");
    expect(vendorUpdates[0]).toEqual(expect.objectContaining({ shop_image_url: body.url, shop_image_kind: "normal" }));
  });

  it("R2 があれば版入りのキーに置き、URL を保存してから前の写真を消す", async () => {
    r2 = fakeR2;
    const old = `shops/${VENDOR}/store/main-aaaaaaaaaaaaaaaa.webp`;
    r2Objects.set(old, { bytes: new Uint8Array([1]), contentType: "image/webp", lastModified: new Date(0) });

    const res = await post({ vendorId: VENDOR, main: await photo(900, 600), thumb: await photo(120, 80) });

    expect(res.status).toBe(200);
    expect(upload).not.toHaveBeenCalled();
    const keys = [...r2Objects.keys()].sort();
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(new RegExp(`^shops/${VENDOR}/store/main-[0-9a-f]{16}\\.webp$`));
    expect(vendorUpdates[0].shop_image_url).toBe(`${R2_BASE}/${keys[0]}`);
  });

  it("URL を保存できなかったら 500 で、前の写真は消さない", async () => {
    r2 = fakeR2;
    updatedRows = [];
    const old = `shops/${VENDOR}/store/main-aaaaaaaaaaaaaaaa.webp`;
    r2Objects.set(old, { bytes: new Uint8Array([1]), contentType: "image/webp", lastModified: new Date(0) });

    const res = await post({ vendorId: VENDOR, main: await photo(900, 600), thumb: await photo(120, 80) });

    expect(res.status).toBe(500);
    expect(r2Objects.has(old)).toBe(true);
  });

  it("画像でないものは 400", async () => {
    const res = await post({ vendorId: VENDOR, main: Buffer.from("<html>"), thumb: await photo(4, 4) });
    expect(res.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });

  it("全周写真のサムネイルだけの切り直し: R2 の写真なら R2 で新しい版に写す", async () => {
    r2 = fakeR2;
    const main = await sharp(await photo(800, 400)).webp().toBuffer();
    const current = `shops/${VENDOR}/store/main-aaaaaaaaaaaaaaaa.webp`;
    r2Objects.set(current, { bytes: new Uint8Array(main), contentType: "image/webp", lastModified: new Date(0) });
    vendorRow = { shop_image_url: `${R2_BASE}/${current}`, shop_image_kind: "panorama" };

    const res = await post({ vendorId: VENDOR, thumb: await photo(200, 100), sourceUrl: `${R2_BASE}/${current}` });

    expect(res.status).toBe(200);
    expect(r2Objects.has(current)).toBe(false);
    const saved = vendorUpdates[0];
    expect(saved).not.toHaveProperty("shop_image_kind");
    expect(saved.shop_image_url).toMatch(new RegExp(`^${R2_BASE}/shops/${VENDOR}/store/main-[0-9a-f]{16}\\.webp$`));
  });

  it("切り直しの元の写真が今の写真と違えば 409 で、何も置かない", async () => {
    vendorRow = { shop_image_url: SUPABASE_MAIN + "?v=2", shop_image_kind: "panorama" };

    const res = await post({ vendorId: VENDOR, thumb: await photo(200, 100), sourceUrl: OTHER_SUPABASE_MAIN });

    expect(res.status).toBe(409);
    expect(upload).not.toHaveBeenCalled();
    expect(vendorUpdates).toHaveLength(0);
  });

  it("Supabase の写真なら Supabase でサムネイルを置き直す（元の写真の ?v= は違ってよい）", async () => {
    vendorRow = { shop_image_url: SUPABASE_MAIN + "?v=2", shop_image_kind: "panorama" };

    const res = await post({ vendorId: VENDOR, thumb: await photo(200, 100), sourceUrl: SUPABASE_MAIN + "?v=1" });

    expect(res.status).toBe(200);
    expect(upload.mock.calls.map((c) => c[0])).toEqual([`${VENDOR}/store-thumb.webp`]);
  });

  it("R2 が使えないときの R2 の写真は、Supabase に置いて成功にせず 400", async () => {
    const current = `${R2_BASE}/shops/${VENDOR}/store/main-aaaaaaaaaaaaaaaa.webp`;
    vendorRow = { shop_image_url: current, shop_image_kind: "panorama" };

    const res = await post({ vendorId: VENDOR, thumb: await photo(200, 100), sourceUrl: current });

    expect(res.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
    expect(vendorUpdates).toHaveLength(0);
  });

  it("全周写真が登録されていなければ、切り直しは 400", async () => {
    const res = await post({ vendorId: VENDOR, thumb: await photo(200, 100) });
    expect(res.status).toBe(400);
  });
});

describe("POST の本文の大きさ", () => {
  it("長さの分からない本文は 411 で、読まない", async () => {
    const form = new FormData();
    form.append("vendorId", VENDOR);
    const res = await POST(new Request("https://nicchyo.example/api/vendor/store-image", { method: "POST", body: form }));
    expect(res.status).toBe(411);
  });

  it("大きい WebP はそのまま置かず縮める", async () => {
    const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#33aa66" } }).webp().toBuffer();
    const res = await post({ vendorId: VENDOR, main: big, thumb: await photo(120, 80) });
    expect(res.status).toBe(200);
    const meta = await sharp(upload.mock.calls[0][1] as Buffer).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBe(1200);
  });
});

describe("DELETE /api/vendor/store-image", () => {
  it("URL を空にして種類を普通に戻し、Supabase と R2 の写真を消す", async () => {
    r2 = fakeR2;
    r2Objects.set(`shops/${VENDOR}/store/main-aaaaaaaaaaaaaaaa.webp`, { bytes: new Uint8Array([1]), contentType: "image/webp", lastModified: new Date() });
    list.mockResolvedValue({ data: [{ name: "store-main.webp" }, { name: "store-thumb.webp" }, { name: "product-p1.webp" }] });

    const res = await del({ vendorId: VENDOR });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(vendorUpdates[0]).toEqual(expect.objectContaining({ shop_image_url: null, shop_image_kind: "normal" }));
    expect(remove).toHaveBeenCalledWith([`${VENDOR}/store-main.webp`, `${VENDOR}/store-thumb.webp`]);
    expect(r2Objects.size).toBe(0);
  });

  it("違う店舗なら 403 で、何も変えない", async () => {
    const res = await del({ vendorId: "00000000-0000-4000-8000-0000000000ff" });
    expect(res.status).toBe(403);
    expect(vendorUpdates).toHaveLength(0);
    expect(remove).not.toHaveBeenCalled();
  });

  it("URL を空にできなければ 500 で、写真は消さない", async () => {
    updatedRows = [];
    const res = await del({ vendorId: VENDOR });
    expect(res.status).toBe(500);
    expect(remove).not.toHaveBeenCalled();
  });
});
