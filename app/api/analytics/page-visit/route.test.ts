import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/analytics/collectionSettings.server", () => ({ isAnalyticsCollectionEnabled: async () => true }));

const getAll = vi.fn();
const getUser = vi.fn();
const insert = vi.fn();
const rpc = vi.fn();
const cookieInsert = vi.fn();
const adminClient = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll, get: () => ({ value: "0123456789abcdef0123" }) }),
}));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({
    auth: { getUser: () => getUser() },
    from: () => ({ insert: cookieInsert }),
  }),
}));
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => adminClient(),
}));

import { NextRequest } from "next/server";
import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/analytics/page-visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("POST /api/analytics/page-visit の来訪者数カウント", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAll.mockReturnValue([{ name: "sb-test-auth-token.0" }]);
    adminClient.mockReturnValue({ from: () => ({ insert }), rpc });
    insert.mockResolvedValue({ error: null });
    rpc.mockResolvedValue({ data: true, error: null });
    getUser.mockResolvedValue({ data: { user: null } });
  });

  it("匿名訪問は認証を呼ばず、記録と日次集計に同じクライアントを使う", async () => {
    getAll.mockReturnValue([]);
    await post({ path: "/map", durationSeconds: 10 });
    expect(getUser).not.toHaveBeenCalled();
    expect(adminClient).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ user_role: null }));
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("service roleだけで記録し、Cookieクライアントの直接INSERTを使わない", async () => {
    await post({ path: "/map", durationSeconds: 1 });
    expect(insert).toHaveBeenCalled();
    expect(cookieInsert).not.toHaveBeenCalled();
  });

  it("service role未設定では公開クライアントへフォールバックしない", async () => {
    adminClient.mockReturnValue(null);
    expect((await post({ path: "/map", durationSeconds: 1 })).status).toBe(503);
    expect(insert).not.toHaveBeenCalled();
    expect(cookieInsert).not.toHaveBeenCalled();
  });

  it("どのページの訪問でも日次の来訪者数に数える", async () => {
    await post({ path: "/map", durationSeconds: 1 });
    expect(rpc).toHaveBeenCalledWith("track_home_visit", {
      p_visit_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      p_visitor_key: "0123456789abcdef0123",
    });
  });

  it("管理者の閲覧は数えない", async () => {
    getUser.mockResolvedValue({ data: { user: { app_metadata: { role: "admin" } } } });
    await post({ path: "/map", durationSeconds: 1 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("user_metadata の role（本人が書き換えられる）では管理者扱いにしない", async () => {
    getUser.mockResolvedValue({ data: { user: { user_metadata: { role: "admin" } } } });
    await post({ path: "/map", durationSeconds: 1 });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ user_role: null }));
    expect(rpc).toHaveBeenCalled();
  });

  it("?q= の検索語は外して記録する（古いクライアントから届いても残さない）", async () => {
    await post({ path: "/map?q=%E5%B1%B1%E7%94%B0&guide=menu", durationSeconds: 1 });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ path: "/map?guide=menu" }));
  });

  it("記録対象外のパスや書き込み失敗では数えない", async () => {
    await post({ path: "/api/x", durationSeconds: 1 });
    insert.mockResolvedValue({ error: { message: "x" } });
    await post({ path: "/map", durationSeconds: 1 });
    expect(rpc).not.toHaveBeenCalled();
  });
});
