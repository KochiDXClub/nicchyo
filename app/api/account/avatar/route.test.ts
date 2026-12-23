// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const USER = "00000000-0000-4000-8000-0000000000b1";
const SUPABASE_BASE = "https://x.supabase.co/storage/v1/object/public/user-avatars";
const upload = vi.fn();
const list = vi.fn();
const remove = vi.fn();
let user: { id: string; user_metadata: Record<string, unknown> } | null;

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}));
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

const URL_ = "https://nicchyo.example/api/account/avatar";
const OLD = new Date(Date.now() - 60 * 60_000);
const photo = () => sharp({ create: { width: 800, height: 600, channels: 3, background: "#3366cc" } }).png().toBuffer();

async function post(body: Buffer | null) {
  const form = new FormData();
  if (body) form.append("photo", new Blob([new Uint8Array(body)]), "me.png");
  const encoded = new Response(form);
  const bytes = await encoded.arrayBuffer();
  return POST(
    new Request(URL_, {
      method: "POST",
      body: bytes,
      headers: { "content-type": encoded.headers.get("content-type")!, "content-length": String(bytes.byteLength) },
    }),
  );
}

const del = () => DELETE(new Request(URL_, { method: "DELETE" }));

beforeEach(() => {
  vi.clearAllMocks();
  r2 = null;
  r2Objects.clear();
  user = { id: USER, user_metadata: {} };
  upload.mockResolvedValue({ error: null });
  list.mockResolvedValue({ data: [] });
  remove.mockResolvedValue({ error: null });
});

describe("POST /api/account/avatar", () => {
  it("ログインしていなければ 401 で、何も置かない", async () => {
    user = null;
    expect((await post(await photo())).status).toBe(401);
    expect(upload).not.toHaveBeenCalled();
  });

  it("R2 が使えないときは、本人のフォルダに 256px の WebP で置き、公開 URL を返す", async () => {
    const res = await post(await photo());

    expect(res.status).toBe(200);
    const [path, bytes, options] = upload.mock.calls[0];
    expect(path).toMatch(new RegExp(`^${USER}/avatar-\\d+\\.webp$`));
    expect(options).toEqual({ contentType: "image/webp", upsert: false });
    const meta = await sharp(bytes as Uint8Array).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 256, 192]);
    expect((await res.json()).url).toBe(`${SUPABASE_BASE}/${path}`);
  });

  it("R2 が使えるときは、avatars/{本人}/{版}.webp に置く", async () => {
    r2 = fakeR2;

    const res = await post(await photo());

    expect(res.status).toBe(200);
    expect(upload).not.toHaveBeenCalled();
    const [key] = [...r2Objects.keys()];
    expect(key).toMatch(new RegExp(`^avatars/${USER}/[0-9a-f]{16}\\.webp$`));
    expect((await res.json()).url).toBe(`${R2_BASE}/${key}`);
  });

  it("写真でないもの・写真のないものは 400", async () => {
    expect((await post(Buffer.from("<html>"))).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });

  it("長さの分からない本文は 411 で、読まない", async () => {
    const res = await POST(new Request(URL_, { method: "POST", body: new FormData() }));
    expect(res.status).toBe(411);
  });
});

describe("DELETE /api/account/avatar（使っていない写真の片付け）", () => {
  it("今のプロフィールが指している写真だけ残して、本人のフォルダのほかの写真を消す", async () => {
    user = { id: USER, user_metadata: { avatarUrl: `${SUPABASE_BASE}/${USER}/avatar-2.webp` } };
    const old = OLD.toISOString();
    list.mockResolvedValue({
      data: [
        { name: "avatar-1.webp", created_at: old },
        { name: "avatar-2.webp", created_at: old },
        { name: "avatar-3.webp", created_at: old },
      ],
    });

    const res = await del();

    expect(await res.json()).toEqual({ ok: true });
    expect(list).toHaveBeenCalledWith(USER);
    expect(remove).toHaveBeenCalledWith([`${USER}/avatar-1.webp`, `${USER}/avatar-3.webp`]);
  });

  it("写真があるときは、別の画面で同時に上げている（置いてから15分以内の）写真を Supabase でも残す", async () => {
    user = { id: USER, user_metadata: { avatarUrl: `${SUPABASE_BASE}/${USER}/avatar-2.webp` } };
    list.mockResolvedValue({
      data: [
        { name: "avatar-1.webp", created_at: OLD.toISOString() },
        { name: "avatar-2.webp", created_at: OLD.toISOString() },
        { name: "avatar-9.webp", created_at: new Date().toISOString() },
      ],
    });

    await del();

    expect(remove).toHaveBeenCalledWith([`${USER}/avatar-1.webp`]);
  });

  it("R2 では今の写真を残し、差し替えのときは置いたばかりの写真も残す", async () => {
    r2 = fakeR2;
    const current = `avatars/${USER}/aaaaaaaaaaaaaaaa.webp`;
    r2Objects.set(current, { bytes: new Uint8Array([1]), lastModified: OLD });
    r2Objects.set(`avatars/${USER}/bbbbbbbbbbbbbbbb.webp`, { bytes: new Uint8Array([1]), lastModified: OLD });
    r2Objects.set(`avatars/${USER}/cccccccccccccccc.webp`, { bytes: new Uint8Array([1]), lastModified: new Date() });
    user = { id: USER, user_metadata: { avatarUrl: `${R2_BASE}/${current}` } };

    await del();

    expect([...r2Objects.keys()].sort()).toEqual([current, `avatars/${USER}/cccccccccccccccc.webp`]);
  });

  it("写真を外したあと（プロフィールが空）は、R2 の写真も猶予なしですべて消す", async () => {
    r2 = fakeR2;
    r2Objects.set(`avatars/${USER}/cccccccccccccccc.webp`, { bytes: new Uint8Array([1]), lastModified: new Date() });
    user = { id: USER, user_metadata: { avatarUrl: "" } };
    list.mockResolvedValue({ data: [{ name: "avatar-1.webp", created_at: new Date().toISOString() }] });

    await del();

    expect(r2Objects.size).toBe(0);
    expect(remove).toHaveBeenCalledWith([`${USER}/avatar-1.webp`]);
  });

  it("ログインしていなければ 401 で、何も消さない", async () => {
    user = null;
    expect((await del()).status).toBe(401);
    expect(list).not.toHaveBeenCalled();
  });
});
