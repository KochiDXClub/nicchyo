import { fetchPublicShopData } from "@/app/(public)/map/services/shopCache";
import { readPublicMarkets } from "@/lib/market/publicMarkets.server";
import { createAnonClient } from "@/lib/supabase/anonClient";
import { fetchEffectivePageVisibility } from "@/lib/pageVisibility/server";
import { resolvePageVisibility, toVisibilityRole } from "@/lib/pageVisibility/resolve";
import { isBlockedState } from "@/lib/pageVisibility/types";

export type PublicPlacement = {
  status: "listed" | "no-pin" | "hidden";
  labels: string[];
  href?: string;
};

/** 公開地図に出ている店を、来訪者と同じ条件で読む。地図ページが一般公開停止中なら "hidden"、読めないときは null か例外。 */
export async function readPublicMap() {
  const settings = await fetchEffectivePageVisibility();
  if (isBlockedState(resolvePageVisibility("/map", toVisibilityRole(null, false), settings).state)) return "hidden" as const;
  const client = createAnonClient();
  if (!client) return null;
  const markets = await readPublicMarkets(client);
  const initial = markets.find((market) => market.slug === "nichiyo") ?? markets[0];
  const { shops, profiles } = await fetchPublicShopData("ja", Promise.resolve({ markets, initial }));
  return { shops, profiles, publicMarketIds: markets.map((market) => market.id) };
}

/** 公開地図と同じ市の優先順・配置・掲載許可を使う。取得失敗はピンなしと区別する。 */
export async function publicPlacement(vendorId: string, labels: Map<number, string>): Promise<PublicPlacement | null> {
  try {
    const map = await readPublicMap();
    if (map === "hidden") return { status: "hidden", labels: [] };
    if (!map) return null;
    const shop = map.shops.find((row) => row.vendorId === vendorId);
    if (!shop) return { status: "no-pin", labels: [] };
    const places = [shop, ...(shop.otherMarketLocations ?? [])];
    const names = places.map((place) => labels.get(place.position));
    if (names.some((name) => !name)) return null;
    return {
      status: "listed",
      labels: names.filter((name): name is string => !!name),
      // 地図は旧番号を店舗指定として受け付けない。
      href: shop.id >= 1000 ? `/map?shop=${shop.id}` : "/map",
    };
  } catch {
    return null;
  }
}
