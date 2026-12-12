// @vitest-environment node
import { expect, it, vi } from "vitest";
import { PATCH } from "./route";

const { createClient, embed } = vi.hoisted(() => ({ createClient: vi.fn(), embed: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/utils/supabase/server", () => ({ createClient }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/ai/openaiFetch", () => ({ requestEmbeddings: embed }));

const noteId = "00000000-0000-4000-8000-000000000001";
const members = [
  { user_id: "alice", vendor_id: "shop-a", role: "member", permissions: ["ai_notes"] },
  { user_id: "bob", vendor_id: "shop-b", role: "member", permissions: ["ai_notes"] },
  { user_id: "carol", vendor_id: "shop-a", role: "member", permissions: ["post"] },
];

// APIが指定した等価条件だけを適用する。DBのRLSを模倣しないため、店舗の絞り忘れはテストで観測できる。
function fixture(userId: string | null) {
  const note = { id: noteId, store_id: "shop-a", title: "支払い", content: "現金", for_visitors: false, for_vendor: true };
  const updates = vi.fn();
  createClient.mockReturnValue({
    auth: { getUser: async () => ({ data: { user: userId && { id: userId, app_metadata: { role: "vendor" } } } }) },
    from(table: string) {
      const tables: Record<string, Record<string, unknown>[]> = { shop_members: members, store_knowledge: [note] };
      let rows = tables[table];
      let patch: Record<string, unknown>;
      return {
        select() { return this; },
        eq(column: string, value: string) {
          rows = rows.filter(row => row[column] === value);
          return this;
        },
        update(values: Record<string, unknown>) {
          updates(values);
          patch = values;
          return this;
        },
        async maybeSingle() { return { data: rows[0] ?? null, error: null }; },
        async single() {
          if (rows.length !== 1) throw new Error("更新対象は1件必要です");
          Object.assign(rows[0], patch);
          return { data: rows[0], error: null };
        },
      };
    },
  });
  return { note, updates };
}

it.each([
  { actor: "未認証", userId: null, status: 401 },
  { actor: "自店舗で編集権限あり", userId: "alice", status: 200 },
  { actor: "別店舗で同じ編集権限あり", userId: "bob", status: 404 },
  { actor: "自店舗で編集権限なし", userId: "carol", status: 403 },
])("覚えごとの届け先を編集する場合、$actor は $status", async ({ userId, status }) => {
  const { note, updates } = fixture(userId);
  const before = { ...note };
  const origin = "https://nicchyo.test";
  const request = new Request(`${origin}/api/vendor/ai-notes/${noteId}`, {
    method: "PATCH", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ title: note.title, content: note.content, forVisitors: true, forVendor: true }),
  });

  const response = await PATCH(request, { params: Promise.resolve({ id: noteId }) });
  expect(response.status).toBe(status);
  expect(updates).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
  if (status === 200) {
    expect(note.for_visitors).toBe(true);
    expect(await response.json()).toMatchObject({ note: { id: noteId, forVisitors: true } });
  } else {
    expect(note).toEqual(before);
  }
  expect(embed).not.toHaveBeenCalled();
});
