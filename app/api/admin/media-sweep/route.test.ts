// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/requireAdminApi", () => ({ createAdminServiceClient: () => ({}) }));
vi.mock("@/lib/objectStorage/r2.server", () => ({ getR2: vi.fn() }));
vi.mock("@/lib/objectStorage/sweep.server", () => ({ sweepOrphanMedia: vi.fn() }));

import { getR2, type R2Storage } from "@/lib/objectStorage/r2.server";
import { sweepOrphanMedia } from "@/lib/objectStorage/sweep.server";
import { GET } from "./route";

const request = (authorization?: string, query = "") =>
  new NextRequest(`https://nicchyo.jp/api/admin/media-sweep${query}`, { headers: authorization ? { authorization } : {} });

describe("画像の掃除の Cron", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("CRON_SECRET", "secret");
    vi.mocked(getR2).mockReturnValue({} as R2Storage);
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, "Bearer wrong"])("認証が無効なら動かない: %s", async (authorization) => {
    expect((await GET(request(authorization))).status).toBe(401);
    expect(sweepOrphanMedia).not.toHaveBeenCalled();
  });

  it("R2 を使っていないときは何もしない", async () => {
    vi.mocked(getR2).mockReturnValue(null);
    expect(await (await GET(request("Bearer secret"))).json()).toEqual({ ok: true, skipped: "r2_not_configured" });
    expect(sweepOrphanMedia).not.toHaveBeenCalled();
  });

  it.each([
    ["", false],
    ["?dryRun=1", true],
  ])("確認だけの指定を伝える: %s", async (query, dryRun) => {
    vi.mocked(sweepOrphanMedia).mockResolvedValueOnce({ areas: {}, deleted: 0, failed: 0 });
    expect(await (await GET(request("Bearer secret", query))).json()).toMatchObject({ ok: true, dryRun });
    expect(vi.mocked(sweepOrphanMedia).mock.calls[0][2]).toMatchObject({ dryRun });
  });

  it.each(["?dryrun=1", "?dryRun=0", "?dryRun=1&x=1"])("知らない指定なら動かない: %s", async (query) => {
    expect((await GET(request("Bearer secret", query))).status).toBe(400);
    expect(sweepOrphanMedia).not.toHaveBeenCalled();
  });

  it("結果を返し、途中で失敗したら 500 にする", async () => {
    vi.mocked(sweepOrphanMedia).mockResolvedValueOnce({ areas: {}, deleted: 2, failed: 0 });
    expect(await (await GET(request("Bearer secret"))).json()).toMatchObject({ ok: true, deleted: 2 });
    vi.mocked(sweepOrphanMedia).mockRejectedValueOnce(new Error("db"));
    expect((await GET(request("Bearer secret"))).status).toBe(500);
  });
});
