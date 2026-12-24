// @vitest-environment node
import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { copyMediaToR2, rollbackReferences } from "./copy-media-to-r2.mjs";

const SUPABASE = "https://p.supabase.co";
const MEDIA = "https://media.example.com";
const VENDOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PRODUCT = "33333333-3333-4333-8333-333333333333";
const POST = "44444444-4444-4444-8444-444444444444";
const USER = "55555555-5555-4555-8555-555555555555";
const EVENT = "66666666-6666-4666-8666-666666666666";
const url = (bucket: string, path: string) => `${SUPABASE}/storage/v1/object/public/${bucket}/${path}`;

type Row = Record<string, unknown>;
let webp: Uint8Array;
let png: Uint8Array;
beforeAll(async () => {
  const image = sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } });
  webp = new Uint8Array(await image.clone().webp().toBuffer());
  png = new Uint8Array(await image.clone().png().toBuffer());
});

function fakeDb(tables: Record<string, Row[]>, files: Record<string, Uint8Array>, users: Row[] = []) {
  const from = (table: string) => {
    const rows = tables[table] ?? [];
    return {
      select: () => {
        return {
          not: (column: string) => {
            const found = rows.filter((row) => row[column] != null);
            const ordered = { order: () => ordered, range: async (a: number, b: number) => ({ data: found.slice(a, b + 1).map((r) => ({ ...r })), error: null }) };
            return ordered;
          },
        };
      },
      update: (values: Row) => ({
        match: (where: Row) => ({
          select: async () => {
            const hit = rows.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));
            hit.forEach((row) => Object.assign(row, values));
            return { data: hit, error: null };
          },
        }),
      }),
    };
  };
  const find = (id: string) => users.find((user) => user.id === id) as { user_metadata: Row };
  return {
    from,
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          const bytes = files[`${bucket}/${path}`];
          return bytes ? { data: new Blob([bytes as BlobPart]), error: null } : { data: null, error: { message: "not found" } };
        },
      }),
    },
    auth: {
      admin: {
        listUsers: async ({ page }: { page: number }) => ({ data: { users: page === 1 ? users : [] }, error: null }),
        getUserById: async (id: string) => ({ data: { user: find(id) }, error: null }),
        updateUserById: async (id: string, { user_metadata }: { user_metadata: Row }) => {
          Object.assign(find(id).user_metadata, user_metadata);
          return { data: {}, error: null };
        },
      },
    },
  };
}

function fakeR2() {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    get: async (bucket: string, key: string) => {
      const bytes = objects.get(`${bucket}/${key}`);
      return bytes ? { body: new Blob([bytes as BlobPart]), contentType: "" } : null;
    },
    put: vi.fn(async (bucket: string, key: string, bytes: Uint8Array) => void objects.set(`${bucket}/${key}`, bytes)),
    publicUrl: (key: string) => `${MEDIA}/${key}`,
    publicKeyFromUrl: (value: string) => (value.startsWith(`${MEDIA}/`) ? value.slice(MEDIA.length + 1) : null),
  };
}

function fixture() {
  const eventPath = `market-events/1767225600000-${EVENT}.png`;
  const tables: Record<string, Row[]> = {
    vendors: [{ id: VENDOR, shop_image_url: `${url("vendor-images", `${VENDOR}/store-main.webp`)}?v=1` }],
    products: [{ id: PRODUCT, vendor_id: VENDOR, image_url: url("vendor-images", `${VENDOR}/product-${OTHER}.webp`) }],
    market_days: [
      { market_id: "a", market_date: "2026-01-04", image_url: url("vendor-images", eventPath) },
      { market_id: "b", market_date: "2026-01-04", image_url: null },
    ],
    vendor_inquiries: [{ id: "q", vendor_id: VENDOR, image_url: `inquiry-image:${VENDOR}/inquiries/1760000000.png` }],
    vendor_contents: [{ id: POST, vendor_id: VENDOR, image_url: `/api/stories/media/${POST}` }],
  };
  const users = [{ id: USER, user_metadata: { name: "n", avatarUrl: url("user-avatars", `${USER}/avatar-1.webp`) } }];
  const files = {
    [`vendor-images/${VENDOR}/store-main.webp`]: webp,
    [`vendor-images/${VENDOR}/store-thumb.webp`]: webp,
    [`vendor-images/${VENDOR}/product-${OTHER}.webp`]: webp,
    [`vendor-images/${eventPath}`]: png,
    [`user-avatars/${USER}/avatar-1.webp`]: webp,
    [`vendor-inquiry-images/${VENDOR}/inquiries/1760000000.png`]: png,
    [`story-archive-images/${VENDOR}/${POST}`]: webp,
  };
  return { tables, users, files, db: fakeDb(tables, files, users), r2: fakeR2() };
}

const options = { supabaseUrl: SUPABASE };

describe("copyMediaToR2", () => {
  it("既定は確認だけで、R2 にも DB にも書かない", async () => {
    const f = fixture();
    const before = structuredClone([f.tables, f.users]);
    const { summary } = await copyMediaToR2(f.db, f.r2, options);
    expect(summary.store).toMatchObject({ todo: 1, copied: 0, rewritten: 0 });
    expect(f.r2.put).not.toHaveBeenCalled();
    expect([f.tables, f.users]).toEqual(before);
  });

  it("copy は R2 に置くだけで、DB の参照は変えない", async () => {
    const f = fixture();
    const before = structuredClone([f.tables, f.users]);
    await copyMediaToR2(f.db, f.r2, { ...options, mode: "copy" });
    expect(f.r2.objects.size).toBe(7);
    expect([f.tables, f.users]).toEqual(before);
  });

  it("rewrite は用途ごとのキーに置いて参照を書き換え、記録から元に戻せる", async () => {
    const f = fixture();
    const before = structuredClone([f.tables, f.users]);
    const records: Row[] = [];
    await copyMediaToR2(f.db, f.r2, { ...options, mode: "rewrite", record: (entry: Row) => records.push(entry) });

    const main = String(f.tables.vendors[0].shop_image_url);
    expect(main.startsWith(`${MEDIA}/`)).toBe(true);
    expect(main).toMatch(new RegExp(`/shops/${VENDOR}/store/main-[0-9a-f]{16}\\.webp$`));
    expect(f.r2.objects.has(`public/${main.slice(MEDIA.length + 1).replace("/main-", "/thumb-")}`)).toBe(true);
    // 別の商品の写真を指していた行も、自分の商品 ID のキーを持つ
    expect(f.tables.products[0].image_url).toMatch(new RegExp(`/shops/${VENDOR}/products/${PRODUCT}-[0-9a-f]{16}\\.webp$`));
    expect(f.tables.market_days[0].image_url).toBe(`${MEDIA}/events/2026/${EVENT}.png`);
    expect(f.tables.market_days[1].image_url).toBeNull();
    expect(f.users[0].user_metadata).toMatchObject({ name: "n", avatarUrl: expect.stringContaining(`${MEDIA}/avatars/${USER}/`) });
    // 連絡の画像は、アプリが受け付ける UUID の名前と WebP にそろえる
    expect(f.tables.vendor_inquiries[0].image_url).toMatch(new RegExp(`^private-media:inquiries/${VENDOR}/[0-9a-f-]{36}\\.webp$`));
    expect(f.tables.vendor_contents[0].image_url).toBe(`/api/stories/media/${POST}`);
    expect(f.r2.objects.has(`private/stories/${VENDOR}/${POST}`)).toBe(true);

    const again = await copyMediaToR2(f.db, f.r2, { ...options, mode: "rewrite" });
    expect(again.summary.store).toMatchObject({ todo: 0, done: 1 });

    expect(await rollbackReferences(f.db, records)).toEqual({ restored: 5, skipped: 0 });
    expect([f.tables, f.users]).toEqual(before);
  });

  it("別の店舗・別のホスト・元のファイルが無い参照は書き換えずに知らせる", async () => {
    const f = fixture();
    f.tables.vendors = [
      { id: VENDOR, shop_image_url: url("vendor-images", `${OTHER}/store-main.webp`) },
      { id: OTHER, shop_image_url: "https://evil.example/storage/v1/object/public/vendor-images/x.webp" },
    ];
    f.tables.products[0].image_url = url("vendor-images", `${VENDOR}/product-${PRODUCT}.webp`);
    const before = structuredClone([f.tables.vendors, f.tables.products]);
    const db = fakeDb(f.tables, f.files, f.users);
    const report = vi.fn();
    const { summary } = await copyMediaToR2(db, f.r2, { ...options, mode: "rewrite", report });
    expect(summary.store).toMatchObject({ unknown: 2, rewritten: 0 });
    expect(summary.product).toMatchObject({ missing: 1, rewritten: 0 });
    expect(report).toHaveBeenCalledTimes(3);
    expect([f.tables.vendors, f.tables.products]).toEqual(before);
  });

  it("R2 に別の中身があれば上書きせず、失敗として数える", async () => {
    const f = fixture();
    f.r2.objects.set(`private/stories/${VENDOR}/${POST}`, png);
    const { summary } = await copyMediaToR2(f.db, f.r2, { ...options, mode: "copy" });
    expect(summary.story).toMatchObject({ failed: 1, copied: 0 });
    expect(f.r2.objects.get(`private/stories/${VENDOR}/${POST}`)).toBe(png);
  });

  it("コピー中に写真が差し替わった行は書き換えない", async () => {
    const f = fixture();
    const next = `${url("vendor-images", `${VENDOR}/store-main.webp`)}?v=2`;
    const { summary } = await copyMediaToR2(f.db, f.r2, {
      ...options,
      mode: "rewrite",
      record: (entry: Row) => {
        if (entry.table === "vendors") f.tables.vendors[0].shop_image_url = next;
      },
    });
    expect(summary.store).toMatchObject({ changed: 1, rewritten: 0 });
    expect(f.tables.vendors[0].shop_image_url).toBe(next);
  });
});
