import { describe, expect, it } from "vitest";
import { createShopMapStatusResolver, type PublicMapSnapshot } from "./shopMapStatus";

const locations = [
  { id: "sun-1", market_id: "sun", store_number: 1 },
  { id: "sun-2", market_id: "sun", store_number: 2 },
  { id: "thu-1", market_id: "thu", store_number: 1 },
];
const assignments = [
  { vendor_id: "shown", location_id: "sun-1", market_date: "2026-11-13" },
  { vendor_id: "replaced", location_id: "sun-1", market_date: "2026-11-06" },
  { vendor_id: "thursday", location_id: "thu-1", market_date: "2026-11-05" },
  { vendor_id: "broken", location_id: "sun-2", market_date: "2026-11-06" },
];
const map: PublicMapSnapshot = {
  shops: [{ vendorId: "shown", name: "おはぎ屋", marketId: "sun", position: 1 }],
  profiles: [],
  publicMarketIds: ["sun"],
};
const vendor = (id: string, over: Partial<Parameters<ReturnType<typeof createShopMapStatusResolver>>[0]> = {}) =>
  ({ id, listingStatus: "allowed" as const, hasFieldRecord: false, ...over });

describe("createShopMapStatusResolver", () => {
  const resolve = createShopMapStatusResolver(map, assignments, locations);

  it("公開マップに出ている店だけを表示中にする", () => {
    expect(resolve(vendor("shown"))).toEqual({ shown: true });
  });

  it.each([
    ["掲載許可が未取得", vendor("shown", { listingStatus: "pending" })],
    ["掲載を断られた", vendor("shown", { listingStatus: "declined" })],
    ["区画に未配置", vendor("none")],
    ["現場記録だけで、区画に未配置", vendor("none", { hasFieldRecord: true })],
    ["同じ区画に「おはぎ屋」を表示中", vendor("replaced")],
    ["非公開の市の区画にだけ配置", vendor("thursday")],
    ["理由を確認できません", vendor("broken")],
  ])("出ていない理由: %s", (reason, target) => {
    expect(resolve(target)).toEqual({ shown: false, reason });
  });

  it("出店予定の公開後は、予定による理由を優先する", () => {
    const scheduled = createShopMapStatusResolver({
      ...map,
      profiles: [
        { vendorId: "replaced", nextMarketStatus: "not_scheduled" },
        { vendorId: "none", nextMarketStatus: "unknown" },
        { vendorId: "broken", nextMarketStatus: "market_closed" },
      ],
    }, assignments, locations);
    expect(scheduled(vendor("replaced"))).toEqual({ shown: false, reason: "次の開催日は出店予定なし" });
    expect(scheduled(vendor("none"))).toEqual({ shown: false, reason: "次の出店予定が未確認" });
    expect(scheduled(vendor("broken"))).toEqual({ shown: false, reason: "次の市は休み" });
  });

  it("地図ページが非公開なら、許可済みの店も表示中にしない", () => {
    expect(createShopMapStatusResolver("hidden", assignments, locations)(vendor("shown")))
      .toEqual({ shown: false, reason: "地図ページが一般公開停止中" });
  });
});
