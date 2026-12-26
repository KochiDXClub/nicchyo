import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth/requireAdminApi", () => ({ createAdminServiceClient: () => ({}) }));
vi.mock("@/lib/supabase/anonClient", () => ({ createAnonClient: () => ({}) }));
vi.mock("@/lib/market/daySnapshot.server", () => ({ saveDaySnapshots: vi.fn() }));

import { saveDaySnapshots } from "@/lib/market/daySnapshot.server";
import { GET } from "./route";

const request = (query = "", authorization: string | null = "Bearer test-cron-secret") =>
  new NextRequest(`https://nicchyo.jp/api/admin/market-day-snapshots${query}`, { headers: authorization ? { authorization } : {} });

describe("開催日の出店の写しの Cron", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    // JST 2026-12-27（日）19:10
    vi.setSystemTime(new Date("2026-12-27T10:10:00Z"));
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
    vi.mocked(saveDaySnapshots).mockResolvedValue({ targets: 1, saved: 1, empty: 0, failed: 0 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([null, "Bearer wrong-secret"])("認証が無効なら実行しない: %s", async (authorization) => {
    expect((await GET(request("", authorization))).status).toBe(401);
    expect(saveDaySnapshots).not.toHaveBeenCalled();
  });

  it("夕方の定期実行は当日までを保存する", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(saveDaySnapshots).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ from: "2026-12-20", to: "2026-12-27", recapture: false }));
  });

  it("市が終わる前に呼ばれたら、当日の写しは取らない", async () => {
    vi.setSystemTime(new Date("2026-12-27T08:59:00Z")); // JST 17:59
    await GET(request());
    expect(saveDaySnapshots).toHaveBeenCalledWith(expect.objectContaining({ to: "2026-12-26" }));
    expect((await GET(request("?recapture=2026-12-27"))).status).toBe(400);
  });

  it("recapture はその1日だけを取り直す", async () => {
    await GET(request("?recapture=2026-12-27"));
    expect(saveDaySnapshots).toHaveBeenCalledWith(expect.objectContaining({ from: "2026-12-27", to: "2026-12-27", recapture: true }));
  });

  it.each(["", "yesterday", "2026-02-30", "2026-12-19", "2026-12-28"])("範囲の外や正しくない日付は断る: %s", async (date) => {
    expect((await GET(request(`?recapture=${date}`))).status).toBe(400);
    expect(saveDaySnapshots).not.toHaveBeenCalled();
  });

  it("1件も保存できず失敗したら 502 を返す", async () => {
    vi.mocked(saveDaySnapshots).mockResolvedValue({ targets: 1, saved: 0, empty: 0, failed: 1 });
    expect((await GET(request())).status).toBe(502);
  });
});
