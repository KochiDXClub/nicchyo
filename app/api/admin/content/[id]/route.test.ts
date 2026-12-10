import { beforeEach, describe, expect, it, vi } from "vitest";

const adminClient = vi.hoisted(() => ({ current: null as unknown }));
const deleteResult = vi.hoisted(() => ({ current: { data: [] as unknown[] | null, error: null as { message: string } | null } }));

vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/auth/requireAdminApi", () => ({ authorizeAdmin: async () => ({ user: { id: "admin" } }) }));
vi.mock("@/lib/supabase/adminClient", () => ({ createAdminClient: () => adminClient.current }));

import { DELETE } from "./route";

function fakeAdminClient() {
  const chain = {
    delete: () => chain,
    eq: () => chain,
    select: async () => deleteResult.current,
  };
  return { from: () => chain };
}

const callDelete = () =>
  DELETE(new Request("http://localhost/api/admin/content/x", { method: "DELETE" }), {
    params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000001" }),
  });

describe("DELETE /api/admin/content/[id]", () => {
  beforeEach(() => {
    adminClient.current = fakeAdminClient();
    deleteResult.current = { data: [{ id: "00000000-0000-0000-0000-000000000001" }], error: null };
  });

  it("消せたら success を返す", async () => {
    const res = await callDelete();
    expect(res.status).toBe(200);
  });

  it("0 件（存在しない・消せなかった）なら成功と返さず 404", async () => {
    deleteResult.current = { data: [], error: null };
    const res = await callDelete();
    expect(res.status).toBe(404);
  });

  it("サービスキーが無いときは、ログイン中の利用者の権限で書かずに 503", async () => {
    adminClient.current = null;
    const res = await callDelete();
    expect(res.status).toBe(503);
  });
});
