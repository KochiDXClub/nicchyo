/**
 * 道と市の対応（map_road_markets）の差分計算。DB には触らない純粋関数。
 *
 * 道は複数の市で使える。主の市（map_roads.market_id）は必ず対応に含まれる
 * （DB のトリガーで守られている）ので、ここでも希望一覧には必ず主の市を入れる。
 */

export type RoadMarketPair = { road_id: string; market_id: string };

/** 希望する市の一覧に主の市を足し、重複を除いて並べる */
export function withPrimaryMarket(primaryMarketId: string | null | undefined, marketIds: readonly string[]): string[] {
  const set = new Set(marketIds);
  if (primaryMarketId) set.add(primaryMarketId);
  return [...set].sort();
}

/**
 * 今の対応（current）と希望（desired）から、追加すべき組と削除すべき組を求める。
 * desired に無い道は触らない（市の一覧を送ってこない古いクライアントの保存で、対応を消さないため）。
 */
export function diffRoadMarkets(
  current: readonly RoadMarketPair[],
  desired: readonly { roadId: string; marketIds: readonly string[] }[]
): { toAdd: RoadMarketPair[]; toRemove: RoadMarketPair[] } {
  const desiredByRoad = new Map(desired.map((d) => [d.roadId, new Set(d.marketIds)]));
  const currentKeys = new Set(current.map((p) => `${p.road_id}|${p.market_id}`));

  const toRemove = current.filter((p) => {
    const wanted = desiredByRoad.get(p.road_id);
    return wanted !== undefined && !wanted.has(p.market_id);
  });

  const toAdd: RoadMarketPair[] = [];
  for (const d of desired) {
    for (const marketId of d.marketIds) {
      if (!currentKeys.has(`${d.roadId}|${marketId}`)) toAdd.push({ road_id: d.roadId, market_id: marketId });
    }
  }

  return { toAdd, toRemove };
}
