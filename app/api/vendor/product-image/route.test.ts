// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const VENDOR = "00000000-0000-4000-8000-00000000000c";
const P1 = "00000000-0000-4000-8000-0000000000a1";
const P2 = "00000000-0000-4000-8000-0000000000a2";
const upload = vi.fn();
const list = vi.fn();
const remove = vi.fn();
const productUpdates: { values: Record<string, unknown>; filters: string[] }[] = [];
let productRows: { id: string; image_url: string | null }[];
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
        getPublicUrl: (path: string) => ({ data: { publicUrl: `${SUPABASE_BASE}/${path}` } }),
      }),
    },
  }),
}));

/** R2 の代わり。null のあいだは Supabase Storage の処理を通る */
const r2Objects = new Map<string, { bytes: Uint8Array; lastModified: Date }>();
const R2_BASE = "https://media.nicchyo.jp";
const fakeR2 = {
  put: vi.fn(async (_bucket: string, key: string, bytes: Uint8Array) => {
    r2Objects.set(key, { bytes, lastModified: new Date() });
  }),
  delete: vi.fn(async (_bucket: string, key: string) => {
    r2Objects.delete(key);
  }),
  deleteMany: vi.fn(async (_bucket: string, keys: string[]) => keys.forEach((key) => r2Objects.delete(key))),
  listObjects: vi.fn(async (_bucket: string, prefix: string) =>
    [...r2Objects.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, o]) => ({ key, lastModified: o.lastModified })),
  ),
  publicUrl: (key: string) => `${R2_BASE}/${key}`,
  publicKeyFromUrl: (url: string) => (url.startsWith(`${R2_BASE}/`) ? url.slice(R2_BASE.length + 1) : null),
};
let r2: typeof fakeR2 | null = null;
vi.mock("@/lib/objectStorage/r2.server", () => ({ getR2: () => r2 }));

import { DELETE, POST } from "./route";

const SUPABASE_BASE = "https://x.supabase.co/storage/v1/object/public/vendor-images";
const URL_ = "https://nicchyo.example/api/vendor/product-image";
const OLD = new Date(Date.now() - 60 * 60_000);

const photo = (format: "png" | "webp" = "png") =>
  sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#cc3300" } })[format]().toBuffer();

async function post(fields: { vendorId?: string; productId?: string; photo?: Buffer }) {
  const form = new FormData();
  if (fields.vendorId !== undefined) form.append("vendorId", fields.vendorId);
  if (fields.productId !== undefined) form.append("productId", fields.productId);
  if (fields.photo) form.append("photo", new Blob([new Uint8Array(fields.photo)]), "photo.png");
  // テストの Request は content-length を付けないので、ブラウザと同じく付ける
  const body = new Response(form);
  const bytes = await body.arrayBuffer();
  return POST(
    new Request(URL_, {
      method: "POST",
      body: bytes,
      headers: { "content-type": body.headers.get("content-type")!, "content-length": String(bytes.byteLength) },
    }),
  );
}

const del = (body: unknown) => DELETE(new Request(URL_, { method: "DELETE", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  r2 = null;
  r2Objects.clear();
  productUpdates.length = 0;
  productRows = [{ id: P1, image_url: null }];
  updatedRows = [{ id: P1 }];
  upload.mockResolvedValue({ error: null });
  list.mockResolvedValue({ data: [] });
  remove.mockResolvedValue({ error: null });
  const supabase = {
    from: () => ({
      select: () => ({ eq: async () => ({ data: productRows, error: null }) }),
      update: (values: Record<string, unknown>) => {
        const update = { values, filters: [] as string[] };
        productUpdates.push(update);
        const builder = {
          eq: (column: string, value: unknown) => {
            update.filters.push(`${column}=${String(value)}`);
            return builder;
          },
          select: async () => ({ data: updatedRows, error: null }),
        };
        return builder;
      },
    }),
  };
  authResult = { ok: true, user: { id: "user-1" }, vendorId: VENDOR, supabase };
});

describe("POST /api/vendor/product-image", () => {
  it("ログインしていなければ、その応答をそのまま返す", async () => {
    authResult = { ok: false, response: new Response(null, { status: 401 }) };
    expect((await post({ vendorId: VENDOR, productId: P1, photo: await photo() })).status).toBe(401);
  });

  it("ログイン中と別の店舗には置かない", async () => {
    const res = await post({ vendorId: "00000000-0000-4000-8000-0000000000ff", productId: P1, photo: await photo() });
    expect(res.status).toBe(403);
    expect(upload).not.toHaveBeenCalled();
  });

  it("自店舗の商品の行でなければ 404 で、何も置かない", async () => {
    const res = await post({ vendorId: VENDOR, productId: P2, photo: await photo() });
    expect(res.status).toBe(404);
    expect(upload).not.toHaveBeenCalled();
  });

  it("R2 が使えないときは、Supabase に WebP で置き、本人の権限で ?v= 付きの URL を保存して、前の形式の写真を消す", async () => {
    list.mockResolvedValue({ data: [{ name: `product-${P1}.jpg` }, { name: `product-${P1}.webp` }] });

    const res = await post({ vendorId: VENDOR, productId: P1, photo: await photo() });

    expect(res.status).toBe(200);
    expect(upload).toHaveBeenCalledWith(`${VENDOR}/product-${P1}.webp`, expect.any(Uint8Array), {
      contentType: "image/webp",
      upsert: true,
    });
    const stored = upload.mock.calls[0][1] as Uint8Array;
    const meta = await sharp(stored).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 1200, 600]);
    expect(productUpdates[0].values.image_url).toMatch(new RegExp(`^${SUPABASE_BASE}/${VENDOR}/product-${P1}\\.webp\\?v=\\d+$`));
    expect(productUpdates[0].filters).toEqual([`id=${P1}`, `vendor_id=${VENDOR}`]);
    expect(remove).toHaveBeenCalledWith([`${VENDOR}/product-${P1}.jpg`]);
  });

  it("R2 が使えるときは、版入りのキーに置き、前の版と Supabase の前の写真を片付ける", async () => {
    r2 = fakeR2;
    const oldKey = `shops/${VENDOR}/products/${P1}-aaaaaaaaaaaaaaaa.webp`;
    r2Objects.set(oldKey, { bytes: new Uint8Array([1]), lastModified: OLD });
    productRows = [{ id: P1, image_url: `${SUPABASE_BASE}/${VENDOR}/product-${P1}.webp?v=1` }];
    list.mockResolvedValue({ data: [{ name: `product-${P1}.webp` }] });

    const res = await post({ vendorId: VENDOR, productId: P1, photo: await photo("webp") });

    expect(res.status).toBe(200);
    expect(upload).not.toHaveBeenCalled();
    const keys = [...r2Objects.keys()];
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(new RegExp(`^shops/${VENDOR}/products/${P1}-[0-9a-f]{16}\\.webp$`));
    expect(productUpdates[0].values.image_url).toBe(`${R2_BASE}/${keys[0]}`);
    expect(remove).toHaveBeenCalledWith([`${VENDOR}/product-${P1}.webp`]);
  });

  it("前の写真をほかの商品の行も使っているときは、前の写真を消さない（看板商品の名前を変えて引き継いだとき）", async () => {
    r2 = fakeR2;
    const shared = `shops/${VENDOR}/products/${P1}-aaaaaaaaaaaaaaaa.webp`;
    r2Objects.set(shared, { bytes: new Uint8Array([1]), lastModified: OLD });
    productRows = [
      { id: P1, image_url: `${R2_BASE}/${shared}` },
      { id: P2, image_url: `${R2_BASE}/${shared}` },
    ];

    const res = await post({ vendorId: VENDOR, productId: P1, photo: await photo() });

    expect(res.status).toBe(200);
    expect(r2Objects.has(shared)).toBe(true);
  });

  it("URL を保存できなかった（RLS で 0 件）ときは失敗にし、Supabase に置いた写真を消す", async () => {
    updatedRows = [];

    const res = await post({ vendorId: VENDOR, productId: P1, photo: await photo() });

    expect(res.status).toBe(500);
    expect(remove).toHaveBeenCalledWith([`${VENDOR}/product-${P1}.webp`]);
  });

  it("写真でないものは 400 で、何も置かない", async () => {
    const res = await post({ vendorId: VENDOR, productId: P1, photo: Buffer.from("<html>") });
    expect(res.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
    expect(productUpdates).toHaveLength(0);
  });

  it("長さの分からない本文は 411 で、読まない", async () => {
    const form = new FormData();
    form.append("vendorId", VENDOR);
    const res = await POST(new Request(URL_, { method: "POST", body: form }));
    expect(res.status).toBe(411);
  });
});

describe("DELETE /api/vendor/product-image（外した商品の写真の片付け）", () => {
  it("どの行からも指されていなければ、Supabase と R2 のその商品の写真を消す", async () => {
    r2 = fakeR2;
    const key = `shops/${VENDOR}/products/${P2}-aaaaaaaaaaaaaaaa.webp`;
    r2Objects.set(key, { bytes: new Uint8Array([1]), lastModified: OLD });
    list.mockResolvedValue({ data: [{ name: `product-${P2}.webp` }] });

    const res = await del({ vendorId: VENDOR, productId: P2 });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(r2Objects.has(key)).toBe(false);
    expect(remove).toHaveBeenCalledWith([`${VENDOR}/product-${P2}.webp`]);
  });

  it("まだどこかの商品の行が使っていれば、消さない", async () => {
    productRows = [{ id: P1, image_url: `${SUPABASE_BASE}/${VENDOR}/product-${P2}.webp?v=1` }];

    const res = await del({ vendorId: VENDOR, productId: P2 });

    expect(await res.json()).toEqual({ ok: true, cleanup: "in-use" });
    expect(remove).not.toHaveBeenCalled();
  });

  it("ログイン中と別の店舗・商品 ID の形が違うものは断る", async () => {
    expect((await del({ vendorId: "00000000-0000-4000-8000-0000000000ff", productId: P2 })).status).toBe(403);
    expect((await del({ vendorId: VENDOR, productId: "../x" })).status).toBe(400);
    expect(remove).not.toHaveBeenCalled();
  });
});
