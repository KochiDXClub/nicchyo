/**
 * 道が使われる市（複数可）の編集。主の市（marketId）は必ず使う市（marketIds）に含める。
 */

type RoadMarkets = { marketId?: string; marketIds?: string[] };

/** 道の使う市の一覧。marketIds が無い古いデータは主の市だけとみなす */
export function roadMarketIds(road: RoadMarkets, fallbackMarketId: string): string[] {
  if (road.marketIds) return road.marketIds;
  const primary = road.marketId ?? fallbackMarketId;
  return primary ? [primary] : [];
}

/**
 * 市を1つ使う／使わないを切り替えた結果。
 * 主の市を外したときは残った先頭の市を主にする。最後の1つは外せないので null。
 */
export function toggleRoadMarket(
  road: RoadMarkets,
  marketId: string,
  on: boolean,
  fallbackMarketId: string
): { marketIds: string[]; marketId: string } | null {
  const base = roadMarketIds(road, fallbackMarketId);
  const marketIds = on
    ? [...new Set([...base, marketId])]
    : base.filter((id) => id !== marketId);
  if (marketIds.length === 0) return null;
  const primary = road.marketId ?? fallbackMarketId;
  const nextPrimary = marketIds.includes(primary) ? primary : marketIds[0];
  return { marketIds, marketId: nextPrimary };
}

/** 主の市を変える。新しい主の市は使う市にも必ず入れる */
export function setPrimaryRoadMarket(
  road: RoadMarkets,
  marketId: string,
  fallbackMarketId: string
): { marketIds: string[]; marketId: string } {
  const marketIds = [...new Set([...roadMarketIds(road, fallbackMarketId), marketId])];
  return { marketIds, marketId };
}
