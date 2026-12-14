import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ profiles: vi.fn(), rollout: vi.fn(), limit: vi.fn(), range: vi.fn(), eq: vi.fn(), is: vi.fn(), occurrences: vi.fn() }));
vi.mock("@/lib/story/occurrences.server", () => ({ loadStoryOccurrences: mocks.occurrences }));
import { NextRequest } from "next/server";
vi.mock("@/lib/market-schedule/rollout.server", () => ({ readPublicScheduleRollout: mocks.rollout }));
vi.mock("@/app/(public)/map/services/shopCache", () => ({ fetchPublicShopProfiles: mocks.profiles }));
vi.mock("@/lib/supabase/anonClient", () => ({ createAnonClient: () => {
  const query = {
    select: () => query,
    eq: (...args: unknown[]) => { mocks.eq(...args); return query; },
    is: (...args: unknown[]) => { mocks.is(...args); return query; },
    not: () => query, gte: () => query, order: () => query, limit: mocks.limit, range: mocks.range,
  };
  return { from: () => query };
} }));
import { GET } from "./route";

const read = (query = "") => GET(new NextRequest(`https://fixture.invalid/api/stories${query}`));
beforeEach(() => vi.clearAllMocks());

it("公開切替の読み取りは投稿の取得を待たずに始める", async () => {
  // 投稿の取得は、公開切替の読み取りが始まるまで結果を返さない（直列なら待ち続けて失敗する）
  let markRolloutStarted!: () => void;
  const rolloutStarted = new Promise<void>((resolve) => (markRolloutStarted = resolve));
  mocks.rollout.mockImplementation(async () => {
    markRolloutStarted();
    return false;
  });
  mocks.limit.mockImplementation(async () => {
    await rolloutStarted;
    return { data: [], error: null };
  });
  const response = await Promise.race([
    read(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("直列に待っている")), 1000)),
  ]);
  expect(await response.json()).toEqual([]);
});

it("出店しない週も公開店舗の近況に固定店舗 ID を付ける", async () => {
  mocks.rollout.mockResolvedValue(true);
  mocks.profiles.mockResolvedValue([{ id: 1001, vendorId: "v1", hasMapLocation: false }]);
  mocks.limit.mockResolvedValue({ data: [{ id: "post", vendor: { id: "v1", shop_name: "八百屋", shop_image_url: null } }], error: null });
  const response = await read();
  expect(await response.json()).toEqual([expect.objectContaining({ vendor: expect.objectContaining({ store_number: 1001 }) })]);
});

it("同じ回の20件を6件ずつ取得し、未公開の市の指定は404にする", async () => {
  const marketId = "1a96583a-795f-4ffa-88c7-de8d18e067a0";
  const date = "2026-12-17";
  mocks.rollout.mockResolvedValue(true);
  mocks.occurrences.mockResolvedValue({ occurrences: [{ marketId, date }] });
  mocks.range.mockResolvedValue({ data: Array.from({ length: 6 }, (_, i) => ({ id: i, vendor: null })), count: 20 });
  const response = await read(`?market=${marketId}&date=${date}&offset=6`);
  expect(await response.json()).toMatchObject({ total: 20, nextOffset: 12 });
  expect(mocks.range).toHaveBeenCalledWith(6, 11);
  expect(mocks.eq).toHaveBeenCalledWith("market_id", marketId);
  expect(mocks.eq).toHaveBeenCalledWith("market_date", date);
  expect(mocks.eq).toHaveBeenCalledWith("vendor.listing_status", "allowed");

  mocks.occurrences.mockResolvedValue({ occurrences: [] });
  expect((await read(`?market=${marketId}&date=${date}`)).status).toBe(404);
  expect(mocks.range).toHaveBeenCalledTimes(1);
});

it("投稿の候補には休市・中止を含めず、指定なしは別に読む", async () => {
  mocks.occurrences.mockResolvedValue({
    occurrences: [{ status: "open" }, { status: "special" }, { status: "closed" }, { status: "cancelled" }],
  });
  expect(await (await read("?options=1")).json()).toEqual({ occurrences: [{ status: "open" }, { status: "special" }] });
  expect(mocks.occurrences).toHaveBeenCalledWith({ futureOnly: true });
  mocks.range.mockResolvedValue({ data: [], count: 0 });
  expect(await (await read("?unassigned=1")).json()).toEqual({ stories: [], nextOffset: null, total: 0 });
  expect(mocks.is).toHaveBeenCalledWith("market_id", null);
});
