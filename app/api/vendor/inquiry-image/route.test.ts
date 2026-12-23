// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const VENDOR = "00000000-0000-4000-8000-00000000000c";
const OTHER = "00000000-0000-4000-8000-00000000000d";
const upload = vi.fn();
const remove = vi.fn();
const permissions: unknown[] = [];
let authResult: unknown;
let inquiryRows: { id: string }[];
let inquiryError: unknown;
const inquiryFilters: [string, unknown][] = [];

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/vendor/shopContext.server", () => ({
  requireVendorContext: async (options: { permission?: string }) => {
    permissions.push(options.permission);
    return authResult;
  },
}));
vi.mock("@/utils/supabase/server", () => ({
  createClientWithExtensions: () => {
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        inquiryFilters.push([column, value]);
        return query;
      },
      limit: async () => ({ data: inquiryRows, error: inquiryError }),
    };
    return { from: () => query };
  },
}));

const fakeR2 = { put: vi.fn(async () => {}), delete: vi.fn(async () => {}) };
let r2: typeof fakeR2 | null = null;
vi.mock("@/lib/objectStorage/r2.server", () => ({ getR2: () => r2 }));

import { DELETE, POST } from "./route";

const URL_ = "https://nicchyo.example/api/vendor/inquiry-image";

const photo = () =>
  sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#3366cc" } }).png().toBuffer();

async function post(fields: { vendorId?: string; photo?: Buffer }) {
  const form = new FormData();
  if (fields.vendorId !== undefined) form.append("vendorId", fields.vendorId);
  if (fields.photo) form.append("photo", new Blob([new Uint8Array(fields.photo)]), "photo.png");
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
  permissions.length = 0;
  inquiryFilters.length = 0;
  r2 = null;
  inquiryRows = [];
  inquiryError = null;
  upload.mockResolvedValue({ error: null });
  remove.mockResolvedValue({ error: null });
  authResult = {
    ok: true,
    user: { id: "user-1" },
    vendorId: VENDOR,
    supabase: { storage: { from: () => ({ upload: (...a: unknown[]) => upload(...a), remove: (...a: unknown[]) => remove(...a) }) } },
  };
});

describe("POST /api/vendor/inquiry-image", () => {
  it("連絡の権限（inquiries）で確かめ、R2 が無ければ本人の権限で Supabase の非公開バケットに WebP で置く", async () => {
    const res = await post({ vendorId: VENDOR, photo: await photo() });
    expect(res.status).toBe(200);
    expect(permissions).toEqual(["inquiries"]);
    const { reference } = await res.json();
    expect(reference).toMatch(new RegExp(`^inquiry-image:${VENDOR}/inquiries/[0-9a-f-]{36}\\.webp$`));
    const [path, bytes, options] = upload.mock.calls[0];
    expect(`inquiry-image:${path}`).toBe(reference);
    expect(options).toMatchObject({ contentType: "image/webp", upsert: false });
    const meta = await sharp(Buffer.from(bytes)).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(1200);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("R2 が使えるときは R2 の非公開バケットに置き、R2 の参照を返す", async () => {
    r2 = fakeR2;
    const res = await post({ vendorId: VENDOR, photo: await photo() });
    const { reference } = await res.json();
    expect(reference).toMatch(new RegExp(`^private-media:inquiries/${VENDOR}/[0-9a-f-]{36}\\.webp$`));
    expect(fakeR2.put).toHaveBeenCalledWith("private", reference.slice("private-media:".length), expect.any(Uint8Array), {
      contentType: "image/webp",
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it("別の店舗・画像なし・画像でない中身は断る", async () => {
    expect((await post({ vendorId: OTHER, photo: await photo() })).status).toBe(403);
    expect((await post({ vendorId: VENDOR })).status).toBe(400);
    expect((await post({ vendorId: VENDOR, photo: Buffer.from("not an image") })).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });

  it("権限が無ければ本文を読まずに返す", async () => {
    authResult = { ok: false, response: new Response(null, { status: 403 }) };
    expect((await post({ vendorId: VENDOR, photo: await photo() })).status).toBe(403);
  });

  it("置けなかったら 500", async () => {
    upload.mockResolvedValue({ error: { message: "denied" } });
    expect((await post({ vendorId: VENDOR, photo: await photo() })).status).toBe(500);
  });
});

describe("DELETE /api/vendor/inquiry-image", () => {
  const supabaseRef = `inquiry-image:${VENDOR}/inquiries/00000000-0000-4000-8000-000000000001.webp`;
  const r2Key = `inquiries/${VENDOR}/00000000-0000-4000-8000-000000000001.webp`;

  it("どの連絡にも使われていない自分の店舗の画像を消す（Supabase）", async () => {
    const res = await del({ vendorId: VENDOR, reference: supabaseRef });
    expect(await res.json()).toEqual({ ok: true });
    expect(inquiryFilters).toEqual([
      ["vendor_id", VENDOR],
      ["image_url", supabaseRef],
    ]);
    expect(remove).toHaveBeenCalledWith([`${VENDOR}/inquiries/00000000-0000-4000-8000-000000000001.webp`]);
  });

  it("R2 の参照なら R2 の非公開バケットから消す", async () => {
    r2 = fakeR2;
    await del({ vendorId: VENDOR, reference: `private-media:${r2Key}` });
    expect(fakeR2.delete).toHaveBeenCalledWith("private", r2Key);
  });

  it("送信済みの連絡が使っている画像は消さない", async () => {
    inquiryRows = [{ id: "inq-1" }];
    const res = await del({ vendorId: VENDOR, reference: supabaseRef });
    expect(await res.json()).toEqual({ ok: true, cleanup: "in-use" });
    expect(remove).not.toHaveBeenCalled();
  });

  it("別の店舗の画像・形の違う参照・別の店舗の画面からの依頼は断る", async () => {
    expect((await del({ vendorId: VENDOR, reference: `private-media:inquiries/${OTHER}/00000000-0000-4000-8000-000000000001.webp` })).status).toBe(400);
    expect((await del({ vendorId: VENDOR, reference: "https://evil.example/a.webp" })).status).toBe(400);
    expect((await del({ vendorId: OTHER, reference: supabaseRef })).status).toBe(403);
    expect(remove).not.toHaveBeenCalled();
    expect(fakeR2.delete).not.toHaveBeenCalled();
  });

  it("R2 の参照なのに R2 が使えないときは 503、連絡を読めないときは 500 で、どちらも消さない", async () => {
    expect((await del({ vendorId: VENDOR, reference: `private-media:${r2Key}` })).status).toBe(503);
    inquiryError = { message: "x" };
    expect((await del({ vendorId: VENDOR, reference: supabaseRef })).status).toBe(500);
    expect(remove).not.toHaveBeenCalled();
  });
});
