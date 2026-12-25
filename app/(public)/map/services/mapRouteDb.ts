import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { createAnonClient } from "@/lib/supabase/anonClient";
import { PUBLIC_MAP_LAYOUT_CACHE_TAG } from "./publicMapCache";
import { fetchAllRows } from "@/lib/supabase/fetchAllRows";
import type { Database } from "@/types/database.types";
import type { MapRoad, MapRoute, MapRoutePoint } from "../types/mapRoute";
import {
  getDefaultMapRouteConfig,
  getDefaultMapRoutePoints,
  getEffectiveMapRouteConfig,
  normalizeMapRoutePoints,
} from "../utils/mapRouteGeometry";

type MapRoutePointRow = {
  id: string;
  latitude: number | null;
  longitude: number | null;
  sort_order: number | null;
  branch_from_id: string | null;
  road_id: string | null;
};

type MapRouteConfigRow = {
  key: string;
  road_half_width_meters: number | null;
  snap_distance_meters: number | null;
  visible_distance_meters: number | null;
};

export function getFallbackMapRoute(): MapRoute {
  return {
    points: getDefaultMapRoutePoints(),
    config: getDefaultMapRouteConfig(),
  };
}

export async function fetchMapRouteFromDb(
  supabase: SupabaseClient<Database>,
  allowSundayFallback = true,
): Promise<MapRoute> {
  const [pointsResult, configResult, roadsResult] = await Promise.all([
    fetchAllRows<MapRoutePointRow>((from, to) => supabase
      .from("map_route_points")
      .select("id, latitude, longitude, sort_order, branch_from_id, road_id")
      .order("sort_order").order("id").range(from, to), { label: "map_route_points" }),
    supabase
      .from("map_route_configs")
      .select("key, road_half_width_meters, snap_distance_meters, visible_distance_meters")
      .eq("key", "default")
      .maybeSingle(),
    // 道の名前・種類（案内の経路が使う）。読めなくても地図は描けるので、失敗は無視する
    supabase.from("map_roads").select("id, name, kind, width_meters, market_id"),
  ]);

  if (pointsResult.error || configResult.error) {
    return allowSundayFallback ? getFallbackMapRoute() : { points: [], config: getDefaultMapRouteConfig() };
  }

  const points = normalizeMapRoutePoints(
    ((pointsResult.data ?? []) as MapRoutePointRow[])
      .map((row): MapRoutePoint | null => {
        if (!row.id || row.latitude == null || row.longitude == null) {
          return null;
        }
        return {
          id: row.id,
          lat: Number(row.latitude),
          lng: Number(row.longitude),
          order: Number(row.sort_order ?? 0),
          branchFromId: row.branch_from_id ?? null,
          roadId: row.road_id ?? null,
        };
      })
      .filter((row): row is MapRoutePoint => row !== null)
  );

  const configRow = configResult.data as MapRouteConfigRow | null;
  const config = getEffectiveMapRouteConfig(
    configRow
      ? {
          key: configRow.key,
          roadHalfWidthMeters: Number(
            configRow.road_half_width_meters ?? getDefaultMapRouteConfig().roadHalfWidthMeters
          ),
          snapDistanceMeters: Number(
            configRow.snap_distance_meters ?? getDefaultMapRouteConfig().snapDistanceMeters
          ),
          visibleDistanceMeters: Number(
            configRow.visible_distance_meters ?? getDefaultMapRouteConfig().visibleDistanceMeters
          ),
        }
      : null
  );

  const roads: MapRoad[] | undefined = roadsResult.error
    ? undefined
    : (roadsResult.data ?? []).map((row) => ({
        id: row.id as string,
        name: row.name as string,
        kind: row.kind as MapRoad["kind"],
        widthMeters: Number(row.width_meters),
        marketId: row.market_id,
      }));

  if (points.length < 2) {
    return {
      points: allowSundayFallback ? getDefaultMapRoutePoints() : [],
      config,
    };
  }

  return {
    points,
    config,
    ...(roads ? { roads } : {}),
  };
}

/**
 * 地図ページ用。公開の道データ（map_route_points・map_route_configs・map_roads）を全員で短い間隔（30秒）共有する。
 * 表示のたびに3クエリ読んでいたのを、共有キャッシュで置き換える。
 * 読めなかったときは空の道を返す fetchMapRouteFromDb の仕様があるため、空はキャッシュさせない。
 */
export const fetchPublicMapRouteCached = unstable_cache(
  async (): Promise<MapRoute> => {
    const anon = createAnonClient();
    if (!anon) throw new Error("Supabase の環境変数が未設定です");
    const route = await fetchMapRouteFromDb(anon as unknown as SupabaseClient<Database>, false);
    if (route.points.length === 0) throw new Error("公開の道データが空です");
    return route;
  },
  ["public-map-route-v1"],
  { revalidate: 30, tags: [PUBLIC_MAP_LAYOUT_CACHE_TAG] }
);
