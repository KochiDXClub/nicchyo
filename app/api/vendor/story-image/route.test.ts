// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const VENDOR = "00000000-0000-4000-8000-00000000000c";
const OTHER = "00000000-0000-4000-8000-00000000000d";
const POST_ID = "00000000-0000-4000-8000-0000000000a1";
const upload = vi.fn();
const remove = vi.fn();
const permissions: unknown[] = [];
let authResult: unknown;
let existing: { data: unknown; error: unknown };
let adminAvailable = true;

vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/vendor/shopContext.server", () => ({
  requireVendorContext: async (options: { permission?: string }) => {
    permissions.push(options.permission);
    return authResult;
  },
}));
vi.mock("@/lib/supabase/adminClient", () => ({
  createTypedAdminClient: () => {
    if (!adminAvailable) return null;
    const query = { select: () => query, eq: () => query, maybeSingle: async () => existing };
    return { from: () => query };
  },
}));

const fakeR2 = { put: vi.fn(async () => {}), delete: vi.fn(async () => {}) };
let r2: typeof fakeR2 | null = null;
vi.mock("@/lib/objectStorage/r2.server", () => {
  class R2ObjectExistsError extends Error {}
  return { getR2: () => r2, R2ObjectExistsError };
});

import { DELETE, POST } from "./route";

const URL_ = "https://nicchyo.example/api/vendor/story-image";
const photo = () => sharp({ create: { width: 1600, height: 900, channels: 3, background: "#22aa55" } }).png().toBuffer();

async function post(fields: { vendorId?: string; postId?: string; photo?: Buffer }) {
  const form = new FormData();
  if (fields.vendorId !== undefined) form.append("vendorId", fields.vendorId);
  if (fields.postId !== undefined) form.append("postId", fields.postId);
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
  r2 = null;
  adminAvailable = true;
  existing = { data: null, error: null };
  upload.mockResolvedValue({ error: null });
  remove.mockResolvedValue({ error: null });
  authResult = {
    ok: true,
    user: { id: "user-1" },
    vendorId: VENDOR,
    supabase: { storage: { from: () => ({ upload: (...a: unknown[]) => upload(...a), remove: (...a: unknown[]) => remove(...a) }) } },
  };
});

describe("POST /api/vendor/story-image", () => {
  it("投稿の権限（post）で確かめ、R2 が無ければ本人の権限で story-archive-images に WebP で置く", async () => {
    const res = await post({ vendorId: VENDOR, postId: POST_ID, photo: await photo() });
    expect(res.status).toBe(200);
    expect(permissions).toEqual(["post"]);
    const [path, bytes, options] = upload.mock.calls[0];
    expect(path).toBe(`${VENDOR}/${POST_ID}`);
    expect(options).toMatchObject({ contentType: "image/webp", upsert: false });
    const meta = await sharp(Buffer.from(bytes)).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(1200);
  });

  it("R2 が使えるときは R2 の非公開バケットの stories/{店舗}/{投稿} に置く", async () => {
    r2 = fakeR2;
    expect((await post({ vendorId: VENDOR, postId: POST_ID, photo: await photo() })).status).toBe(200);
    expect(fakeR2.put).toHaveBeenCalledWith("private", `stories/${VENDOR}/${POST_ID}`, expect.any(Uint8Array), {
      contentType: "image/webp",
      ifNoneMatch: true,
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it("すでに行のある投稿の写真は差し替えさせない（409）", async () => {
    r2 = fakeR2;
    existing = { data: { id: POST_ID }, error: null };
    expect((await post({ vendorId: VENDOR, postId: POST_ID, photo: await photo() })).status).toBe(409);
    expect(fakeR2.put).not.toHaveBeenCalled();
  });

  it("確かめたあとに R2 にファイルができていたら（412）、上書きせず 409", async () => {
    const { R2ObjectExistsError } = await import("@/lib/objectStorage/r2.server");
    r2 = { ...fakeR2, put: vi.fn(async () => { throw new R2ObjectExistsError(); }) };
    expect((await post({ vendorId: VENDOR, postId: POST_ID, photo: await photo() })).status).toBe(409);
  });

  it("別の店舗・不正な投稿 ID・写真なし・画像でない中身は断る", async () => {
    expect((await post({ vendorId: OTHER, postId: POST_ID, photo: await photo() })).status).toBe(403);
    expect((await post({ vendorId: VENDOR, postId: "x", photo: await photo() })).status).toBe(400);
    expect((await post({ vendorId: VENDOR, postId: POST_ID })).status).toBe(400);
    expect((await post({ vendorId: VENDOR, postId: POST_ID, photo: Buffer.from("nope") })).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });

  it("行の有無を確かめられないときは置かない（503）", async () => {
    adminAvailable = false;
    expect((await post({ vendorId: VENDOR, postId: POST_ID, photo: await photo() })).status).toBe(503);
    existing = { data: null, error: { message: "x" } };
    adminAvailable = true;
    expect((await post({ vendorId: VENDOR, postId: POST_ID, photo: await photo() })).status).toBe(503);
    expect(upload).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/vendor/story-image", () => {
  it("行の無い投稿の写真を消す（Supabase と R2）", async () => {
    expect(await (await del({ vendorId: VENDOR, postId: POST_ID })).json()).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith([`${VENDOR}/${POST_ID}`]);
    r2 = fakeR2;
    await del({ vendorId: VENDOR, postId: POST_ID });
    expect(fakeR2.delete).toHaveBeenCalledWith("private", `stories/${VENDOR}/${POST_ID}`);
  });

  it("行のある投稿の写真は消さない", async () => {
    existing = { data: { id: POST_ID }, error: null };
    expect(await (await del({ vendorId: VENDOR, postId: POST_ID })).json()).toEqual({ ok: true, cleanup: "in-use" });
    expect(remove).not.toHaveBeenCalled();
  });

  it("別の店舗の画面からの依頼・不正な投稿 ID は断る", async () => {
    expect((await del({ vendorId: OTHER, postId: POST_ID })).status).toBe(403);
    expect((await del({ vendorId: VENDOR, postId: "../x" })).status).toBe(400);
    expect(remove).not.toHaveBeenCalled();
  });
});
