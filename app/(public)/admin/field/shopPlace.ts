import type { AdminShop } from "@/app/api/admin/shops/route";
import { parseMarketAddress } from "@/lib/market-schedule/address";

type Placed = Pick<AdminShop, "storeNumber" | "places">;
type Place = NonNullable<AdminShop["places"]>[number];

/** 場所の呼び名。住所番号が無いときだけ、見分けるための店番を添える */
export function shopPlaceName(place: Place): string {
  return place.address ? `住所 ${place.address}` : `住所未設定（店番 ${place.storeNumber}）`;
}

/** 店舗の出店場所。場所が無い・複数あって1つに決まらないときは null */
export function describeShopPlace({ places = [], storeNumber }: Placed): string | null {
  if (places.length === 1) return shopPlaceName(places[0]);
  return places.length === 0 && storeNumber !== null ? shopPlaceName({ address: null, storeNumber }) : null;
}

/** 住所番号（「12」なら枝番の 12-1 なども）で探す。店番で探せるのは、住所が無い場所だけ */
export function matchesShopPlace({ places = [], storeNumber }: Placed, query: string): boolean {
  const q = query.normalize("NFKC");
  if (places.length === 0) return storeNumber !== null && String(storeNumber) === q;
  return places.some((place) => place.address ? place.address === q || place.address.startsWith(`${q}-`) : String(place.storeNumber) === q);
}

type SortKey = [group: number, main: number, branch: number];
const compareKeys = (a: SortKey, b: SortKey) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** 場所が複数ある店舗は、いちばん先に来る場所で並べる */
function sortKey({ places = [], storeNumber }: Placed): SortKey {
  const keys = places.map((place): SortKey => {
    const address = place.address ? parseMarketAddress(place.address) : null;
    return address ? [0, address.main, address.branch ?? 0] : [1, place.storeNumber, 0];
  });
  return keys.sort(compareKeys)[0] ?? (storeNumber === null ? [2, 0, 0] : [1, storeNumber, 0]);
}

/** 並び順。住所番号の順、住所の無い場所（店番の順）、場所の無い店舗の順 */
export function compareShopPlaces(a: Placed, b: Placed): number {
  return compareKeys(sortKey(a), sortKey(b));
}
