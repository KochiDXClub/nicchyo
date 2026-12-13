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

/** 公開地図と同じ市の優先順・配置・掲載許可を使う。取得失敗はピンなしと区別する。 */
export async function publicPlacement(vendorId: string, labels: Map<number, string>): Promise<PublicPlacement | null> {
  try {
    const settings = await fetchEffectivePageVisibility();
    if (isBlockedState(resolvePageVisibility("/map", toVisibilityRole(null, false), settings).state)) {
      return { status: "hidden", labels: [] };
    }
    const client = createAnonClient();
    if (!client) return null;
    const markets = await readPublicMarkets(client);
    const initial = markets.find((market) => market.slug === "nichiyo") ?? markets[0];
    const { shops } = await fetchPublicShopData("ja", Promise.resolve({ markets, initial }));
    const shop = shops.find((row) => row.vendorId === vendorId);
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
