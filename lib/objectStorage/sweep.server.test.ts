// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { R2Storage } from "./r2.server";
import { SWEEP_GRACE_MS, sweepOrphanMedia } from "./sweep.server";

const BASE = "https://media.example.com/";
const V = "11111111-1111-4111-8111-111111111111";
const P = "22222222-2222-4222-8222-222222222222";
const Q = "33333333-3333-4333-8333-333333333333";
const NOW = Date.UTC(2027, 0, 10);
const OLD = new Date(NOW - SWEEP_GRACE_MS);

type Rows = Record<string, Record<string, unknown>[]>;

function setup(keys: { public?: string[]; private?: string[] }, tables: Rows = {}, options: { avatarUrl?: string; failTable?: string; placedAt?: Date | null | (() => Date); onReadUsers?: () => void } = {}) {
  const remove = vi.fn(async (_bucket: string, _key: string) => undefined);
  const placedAt = options.placedAt === undefined ? OLD : options.placedAt;
  const r2 = {
    listObjects: async (bucket: "public" | "private", prefix: string) =>
      (keys[bucket] ?? []).filter((key) => key.startsWith(prefix)).map((key) => ({ key, lastModified: typeof placedAt === "function" ? placedAt() : placedAt })),
    delete: remove,
  } as unknown as R2Storage;
  const db = {
    from: (table: string) => {
      const query = {
        select: () => query,
        not: () => query,
        order: () => query,
        range: () => query,
        returns: async () => (table === options.failTable ? { data: null, error: { message: "x" } } : { data: tables[table] ?? [], error: null }),
      };
      return query;
    },
    auth: { admin: { listUsers: async () => {
          options.onReadUsers?.();
          return { data: { users: [{ user_metadata: { avatarUrl: options.avatarUrl } }] }, error: null };
        }, } },
  } as unknown as SupabaseClient;
  return { remove, run: (dryRun = false) => sweepOrphanMedia(db, r2, { now: NOW, dryRun }) };
}

describe("sweepOrphanMedia", () => {
  it("参照のある写真は残し、参照の無い写真だけを消す", async () => {
    const used = {
      main: `shops/${V}/store/main-0123456789abcdef.webp`,
      thumb: `shops/${V}/store/thumb-0123456789abcdef.webp`,
      product: `shops/${V}/products/${P}-0123456789abcdef.webp`,
      event: `events/2026/${P}.png`,
      day: `events/2026/${Q}.png`,
      avatar: `avatars/${V}/0123456789abcdef.webp`,
      inquiry: `inquiries/${V}/${P}.webp`,
      story: `stories/${V}/${P}`,
    };
    const orphans = {
      public: [`shops/${V}/store/main-ffffffffffffffff.webp`, `avatars/${V}/ffffffffffffffff.webp`],
      private: [`inquiries/${V}/${Q}.webp`, `stories/${V}/${Q}`],
    };
    const { remove, run } = setup(
      {
        public: [used.main, used.thumb, used.product, used.event, used.day, used.avatar, ...orphans.public],
        private: [used.inquiry, used.story, `pending/${P}`, ...orphans.private],
      },
      {
        vendors: [{ id: V, shop_image_url: BASE + used.main }],
        products: [{ id: P, image_url: `${BASE}${used.product}?v=1` }],
        market_events: [{ id: P, image_url: BASE + used.event }],
        market_days: [{ market_id: V, market_date: "2026-12-27", image_url: BASE + used.day }],
        vendor_inquiries: [{ id: P, image_url: `private-media:${used.inquiry}` }],
        vendor_contents: [{ id: P, vendor_id: V, image_url: `/api/stories/media/${P}` }],
      },
      { avatarUrl: BASE + used.avatar },
    );
    const result = await run();
    expect(remove.mock.calls.map(([bucket, key]) => `${bucket}:${key}`).sort()).toEqual(
      [...orphans.public.map((key) => `public:${key}`), ...orphans.private.map((key) => `private:${key}`)].sort(),
    );
    expect(result).toMatchObject({ deleted: 4, failed: 0 });
  });

  it.each([new Date(NOW - SWEEP_GRACE_MS + 1), null])("置いてから7日経たないもの・時刻の分からないものは残す", async (placedAt) => {
    const { remove, run } = setup({ public: [`avatars/${V}/ffffffffffffffff.webp`] }, {}, { placedAt });
    expect(await run()).toMatchObject({ deleted: 0 });
    expect(remove).not.toHaveBeenCalled();
  });

  it("参照を読めなかったら何も消さない", async () => {
    const { remove, run } = setup({ public: [`avatars/${V}/ffffffffffffffff.webp`] }, {}, { failTable: "products" });
    await expect(run()).rejects.toThrow("products");
    expect(remove).not.toHaveBeenCalled();
  });

  it("参照の無いものが不自然に多い置き場は消さずに知らせる", async () => {
    const many = Array.from({ length: 21 }, (_, index) => `avatars/${V}/${String(index).padStart(16, "0")}.webp`);
    const { remove, run } = setup({ public: many });
    expect(await run()).toMatchObject({ deleted: 0, failed: 1, areas: { avatars: { orphans: 21, held: true } } });
    expect(remove).not.toHaveBeenCalled();
  });

  it("確認だけなら何も消さず、7日経たないものも含めて件数とキーを返す", async () => {
    const keys = [`avatars/${V}/ffffffffffffffff.webp`, `avatars/${V}/eeeeeeeeeeeeeeee.webp`];
    const old = setup({ public: keys });
    expect(await old.run(true)).toMatchObject({ deleted: 0, areas: { avatars: { objects: 2, orphans: 2, recent: 0, keys } } });
    expect(old.remove).not.toHaveBeenCalled();
    const recent = setup({ public: keys }, {}, { placedAt: new Date(NOW) });
    expect(await recent.run(true)).toMatchObject({ areas: { avatars: { orphans: 0, recent: 2, keys } } });
  });

  it("配信ドメインが変わっても、前のドメインの URL が指す写真を残す", async () => {
    const key = `events/2026/${P}.png`;
    const { remove, run } = setup({ public: [key] }, { market_events: [{ id: P, image_url: `https://old.example.com/media/${key}` }] });
    await run();
    expect(remove).not.toHaveBeenCalled();
  });

  it("参照を読んでいる間に保存された写真を残す", async () => {
    const key = `events/2026/${P}.png`;
    const tables: Rows = {};
    const { remove, run } = setup({ public: [key] }, tables, {
      onReadUsers: () => {
        tables.market_events = [{ id: P, image_url: BASE + key }];
      },
    });
    expect(await run()).toMatchObject({ deleted: 0 });
    expect(remove).not.toHaveBeenCalled();
  });

  it("消す直前に置き直された写真を残す", async () => {
    let listed = 0;
    const key = `avatars/${V}/ffffffffffffffff.webp`;
    const { remove, run } = setup({ public: [key] }, {}, { placedAt: () => ((listed += 1) === 1 ? OLD : new Date(NOW)) });
    expect(await run()).toMatchObject({ deleted: 0 });
    expect(remove).not.toHaveBeenCalled();
  });

  it("1件消せなくても残りを続ける", async () => {
    const { remove, run } = setup({ public: [`avatars/${V}/ffffffffffffffff.webp`, `avatars/${V}/eeeeeeeeeeeeeeee.webp`] });
    remove.mockRejectedValueOnce(new Error("R2"));
    expect(await run()).toMatchObject({ deleted: 1, failed: 1 });
  });
});
