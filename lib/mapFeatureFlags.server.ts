/**
 * 管理画面で保存したマップ動作フラグをサーバー側で読む。
 * system_settings は管理者のみ読める RLS なので、公開ページでは service role で読む
 * （app/api/maintenance-status と同じ方式）。失敗したら既定値を返す。
 */

import { cache } from "react";
import { revalidateTag, unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/adminClient";
import {
  DEFAULT_MAP_FEATURE_FLAGS,
  normalizeMapFeatureFlags,
  type MapFeatureFlags,
} from "./mapFeatureFlags";

export const MAP_FLAGS_SETTINGS_KEY = "map_flags";

/** 保存したあとに呼ぶ。次の表示から、保存した値を読む（最大 60 秒を待たない） */
export const MAP_FLAGS_CACHE_TAG = "map-feature-flags";
export function revalidateMapFeatureFlags() {
  revalidateTag(MAP_FLAGS_CACHE_TAG, { expire: 0 });
}

// layout と page の両方から呼ぶので、1 リクエスト内では 1 回だけ問い合わせる
const readMapFeatureFlagsCached = unstable_cache(async (): Promise<MapFeatureFlags> => {
  const client = createAdminClient();
  if (!client) throw new Error("map flags: admin client unavailable");
  const { data, error } = await client
    .from("system_settings")
    .select("value")
    .eq("key", MAP_FLAGS_SETTINGS_KEY)
    .maybeSingle();
  if (error) throw error;
  return normalizeMapFeatureFlags(data?.value);
}, ["map-feature-flags-v1"], { revalidate: 60, tags: [MAP_FLAGS_CACHE_TAG] });

export const fetchMapFeatureFlags = cache(async (): Promise<MapFeatureFlags> => {
  try {
    return await readMapFeatureFlagsCached();
  } catch {
    // 失敗は例外のままキャッシュに載せない（次の表示で読み直す）。既定値は外側で返す
    return DEFAULT_MAP_FEATURE_FLAGS;
  }
});
