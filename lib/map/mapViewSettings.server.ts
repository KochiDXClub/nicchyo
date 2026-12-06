/**
 * 管理画面で保存したマップの表示範囲をサーバー側で読む。
 *
 * map_view_settings は公開読み取りなので、公開ページ用のキー
 * （publishable / anon）で読む。失敗したら既定値を返す
 * （設定が読めないことでマップが真っ白になるより、今までの範囲で動くほうがよい）。
 *
 * lib/mapFeatureFlags.server.ts と同じく、1リクエスト内では1回だけ問い合わせる。
 */

import { cache } from "react";
import { revalidateTag, unstable_cache } from "next/cache";
import { createAnonClient } from "@/lib/supabase/anonClient";
import {
  DEFAULT_MAP_VIEW_SETTINGS,
  mapViewSettingsFromRow,
  type MapViewSettings,
} from "./mapViewSettings";

export const MAP_VIEW_SETTINGS_KEY = "default";

/** 保存したあとに呼ぶ。次の表示から、保存した範囲を読む */
export const MAP_VIEW_SETTINGS_CACHE_TAG = "map-view-settings";
export function revalidateMapViewSettings() {
  revalidateTag(MAP_VIEW_SETTINGS_CACHE_TAG, { expire: 0 });
}

const readMapViewSettingsCached = unstable_cache(async (): Promise<MapViewSettings> => {
  const client = createAnonClient();
  if (!client) throw new Error("map view settings: anon client unavailable");
  const { data, error } = await client
    .from("map_view_settings")
    .select("mode, padding_meters, north, south, east, west, min_zoom")
    .eq("key", MAP_VIEW_SETTINGS_KEY)
    .maybeSingle();
  if (error) throw error;
  return mapViewSettingsFromRow(data);
}, ["map-view-settings-v1"], { revalidate: 60, tags: [MAP_VIEW_SETTINGS_CACHE_TAG] });

export const fetchMapViewSettings = cache(async (): Promise<MapViewSettings> => {
  try {
    return await readMapViewSettingsCached();
  } catch {
    // 失敗は例外のままキャッシュに載せない（次の表示で読み直す）。既定値は外側で返す
    return DEFAULT_MAP_VIEW_SETTINGS;
  }
});
