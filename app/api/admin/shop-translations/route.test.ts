import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: vi.fn(), createAdminServiceClient: () => ({ rpc }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: vi.fn(), getClientIp: vi.fn() }));
vi.mock("@/lib/i18n/shopTranslation.server", () => ({ syncShopTranslations: vi.fn() }));
vi.mock("@/app/(public)/map/services/shopCache", () => ({ fetchPublicShopProfiles: vi.fn() }));

import { syncShopTranslations } from "@/lib/i18n/shopTranslation.server";
import { fetchPublicShopProfiles } from "@/app/(public)/map/services/shopCache";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { GET, POST } from "./route";

function request(authorization?: string) {
  return new NextRequest("https://nicchyo.jp/api/admin/shop-translations", {
    headers: authorization ? { authorization } : {},
  });
}

describe("店舗翻訳の Cron", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    rpc.mockResolvedValue({ data: "run-1", error: null });
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, "Bearer wrong-secret"])("認証が無効なら翻訳を実行しない: %s", async (authorization) => {
    const response = await GET(request(authorization));
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect(fetchPublicShopProfiles).not.toHaveBeenCalled();
    expect(syncShopTranslations).not.toHaveBeenCalled();
  });

  it("CRON_SECRET が未設定なら実行しない", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(request("Bearer test-cron-secret"))).status).toBe(401);
    expect(syncShopTranslations).not.toHaveBeenCalled();
  });

  it("正しい認証なら公開店舗を30件上限で英訳し、結果を返す", async () => {
    vi.mocked(fetchPublicShopProfiles).mockResolvedValue([]);
    const result = { locale: "en" as const, pending: 40, translated: 30, failed: 0 };
    vi.mocked(syncShopTranslations).mockResolvedValue(result);
    const response = await GET(request("Bearer test-cron-secret"));
    expect(fetchPublicShopProfiles).toHaveBeenCalledWith();
    expect(syncShopTranslations).toHaveBeenCalledExactlyOnceWith({ shops: [], locale: "en", limit: 30, signal: expect.any(AbortSignal) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, results: [result] });
  });

  it("成功済みの定期実行は再配信されても店舗を読み直さない", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    const response = await GET(request("Bearer test-cron-secret"));
    expect(await response.json()).toEqual({ ok: true, results: [], skipped: "already_completed" });
    expect(fetchPublicShopProfiles).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("途中で失敗しても実行を閉じ、次の実行で再試行できる", async () => {
    using log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetchPublicShopProfiles).mockRejectedValueOnce(new Error("private detail")).mockResolvedValue([]);
    const response = await GET(request("Bearer test-cron-secret"));
    expect(response.status).toBe(500);
    expect(JSON.stringify(log.mock.calls)).not.toContain("private detail");
    expect(rpc).toHaveBeenLastCalledWith("finish_shop_translation", {
      p_run_id: "run-1", p_status: "failed", p_translated: 0, p_failed: 0,
    });
    vi.mocked(syncShopTranslations).mockResolvedValue({ locale: "en", pending: 3, translated: 2, failed: 1 });
    expect((await GET(request("Bearer test-cron-secret"))).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("finish_shop_translation", {
      p_run_id: "run-1", p_status: "partial", p_translated: 2, p_failed: 1,
    });
  });

  it("期限後の未着手分を成功扱いにしない", async () => {
    using timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    vi.mocked(fetchPublicShopProfiles).mockResolvedValue([]);
    expect((await GET(request("Bearer test-cron-secret"))).status).toBe(500);
    expect(timeout).toHaveBeenCalledWith(270000);
    expect(syncShopTranslations).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenLastCalledWith("finish_shop_translation", expect.objectContaining({ p_status: "interrupted" }));
  });

  it("完了の記録に失敗したときは成功を返さず、二重に確定しない", async () => {
    rpc.mockResolvedValueOnce({ data: "run-1", error: null }).mockResolvedValueOnce({ error: { code: "P0001" } });
    vi.mocked(fetchPublicShopProfiles).mockResolvedValue([]);
    vi.mocked(syncShopTranslations).mockResolvedValue({ locale: "en", pending: 1, translated: 1, failed: 0 });
    expect((await GET(request("Bearer test-cron-secret"))).status).toBe(500);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("実行履歴が使えない場合は翻訳しない", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "PGRST202" } });
    expect((await GET(request("Bearer test-cron-secret"))).status).toBe(500);
    expect(fetchPublicShopProfiles).not.toHaveBeenCalled();
  });
});

describe("店舗翻訳の手動実行", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    rpc.mockResolvedValue({ data: "run-1", error: null });
    vi.mocked(requireAdminApi).mockResolvedValue({ user: { id: "admin" } } as Awaited<ReturnType<typeof requireAdminApi>>);
  });

  it("定期同期中は手動同期を開始せず、先行する実行を閉じない", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "23505" } });
    const req = new NextRequest("https://nicchyo.jp/api/admin/shop-translations", {
      method: "POST", headers: { origin: "https://nicchyo.jp" },
    });
    expect((await POST(req)).status).toBe(409);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("begin_shop_translation", { p_source: "manual" });
    expect(syncShopTranslations).not.toHaveBeenCalled();
  });

  it("本文なしなら管理者ごとに回数を制限し既定の30件を処理する", async () => {
    const req = new NextRequest("https://nicchyo.jp/api/admin/shop-translations", {
      method: "POST", headers: { origin: "https://nicchyo.jp" },
    });
    vi.mocked(fetchPublicShopProfiles).mockResolvedValue([]);
    vi.mocked(syncShopTranslations).mockResolvedValue({ locale: "en", pending: 0, translated: 0, failed: 0 });
    expect((await POST(req)).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("finish_shop_translation", {
      p_run_id: "run-1", p_status: "succeeded", p_translated: 0, p_failed: 0,
    });
    expect(enforceRateLimit).toHaveBeenCalledWith(req, expect.objectContaining({ identity: "admin", limit: 6 }));
    expect(syncShopTranslations).toHaveBeenCalledWith(expect.objectContaining({ locale: "en", limit: 30 }));
  });

  it.each(["{", "null", "[]"])("不正な本文で既定件数の翻訳を開始しない: %s", async (body) => {
    const req = new NextRequest("https://nicchyo.jp/api/admin/shop-translations", {
      method: "POST", headers: { origin: "https://nicchyo.jp" }, body,
    });
    expect((await POST(req)).status).toBe(400);
    expect(fetchPublicShopProfiles).not.toHaveBeenCalled();
    expect(syncShopTranslations).not.toHaveBeenCalled();
  });
});
