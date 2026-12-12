import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: vi.fn() }));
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
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, "Bearer wrong-secret"])("認証が無効なら翻訳を実行しない: %s", async (authorization) => {
    const response = await GET(request(authorization));
    expect(response.status).toBe(401);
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
});

describe("店舗翻訳の手動実行", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireAdminApi).mockResolvedValue({ user: { id: "admin" } } as Awaited<ReturnType<typeof requireAdminApi>>);
  });

  it("本文なしなら管理者ごとに回数を制限し既定の30件を処理する", async () => {
    const req = new NextRequest("https://nicchyo.jp/api/admin/shop-translations", {
      method: "POST", headers: { origin: "https://nicchyo.jp" },
    });
    vi.mocked(fetchPublicShopProfiles).mockResolvedValue([]);
    expect((await POST(req)).status).toBe(200);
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
