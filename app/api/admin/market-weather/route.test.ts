import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth/requireAdminApi", () => ({ createAdminServiceClient: () => ({}) }));
vi.mock("@/lib/market/weather.server", () => ({ syncMarketWeather: vi.fn() }));

import { syncMarketWeather } from "@/lib/market/weather.server";
import { GET } from "./route";

function request(query = "", authorization: string | null = "Bearer test-cron-secret") {
  return new NextRequest(`https://nicchyo.jp/api/admin/market-weather${query}`, {
    headers: authorization ? { authorization } : {},
  });
}

describe("開催日の天気の Cron", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    // JST 2026-12-23 05:10
    vi.setSystemTime(new Date("2026-12-22T20:10:00Z"));
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
    vi.mocked(syncMarketWeather).mockResolvedValue({ targets: 1, saved: 1, failed: 0 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([null, "Bearer wrong-secret"])("認証が無効なら実行しない: %s", async (authorization) => {
    const response = await GET(request("", authorization));
    expect(response.status).toBe(401);
    expect(syncMarketWeather).not.toHaveBeenCalled();
  });

  it("CRON_SECRET が未設定なら実行しない", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(request())).status).toBe(401);
    expect(syncMarketWeather).not.toHaveBeenCalled();
  });

  it("定期実行は昨日までの7日間（JST）を見直す", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(syncMarketWeather).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      from: "2026-12-16", to: "2026-12-22", today: "2026-12-23", signal: expect.any(AbortSignal),
    }));
    expect(await response.json()).toEqual({ ok: true, from: "2026-12-16", to: "2026-12-22", targets: 1, saved: 1, failed: 0 });
  });

  it("期間を指定すると過去の開催日を埋める", async () => {
    await GET(request("?from=2025-12-22&to=2026-12-22"));
    expect(syncMarketWeather).toHaveBeenCalledWith(expect.objectContaining({ from: "2025-12-22", to: "2026-12-22" }));
  });

  it.each([
    "?from=2026-12-01",
    "?from=2026-12-10&to=2026-12-01",
    "?from=2026-12-01&to=2026-12-23",
    "?from=2025-01-01&to=2026-12-22",
    "?from=2026-02-30&to=2026-03-01",
    "?from=2026-13-01&to=2026-12-22",
    "?from=yesterday&to=2026-12-22",
  ])("正しくない期間は断る: %s", async (query) => {
    const response = await GET(request(query));
    expect(response.status).toBe(400);
    expect(syncMarketWeather).not.toHaveBeenCalled();
  });

  it("全部取れなかったときは失敗として返す", async () => {
    vi.mocked(syncMarketWeather).mockResolvedValue({ targets: 2, saved: 0, failed: 2 });
    expect((await GET(request())).status).toBe(502);
  });

  it("途中の例外は中身を出さずに 500 で返す", async () => {
    using log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(syncMarketWeather).mockRejectedValue(new Error("private detail"));
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("private detail");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private detail");
  });
});
