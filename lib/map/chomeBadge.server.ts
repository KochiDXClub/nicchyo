/**
 * 丁目バッジの表示設定（市の丁目ごとの表示位置・ズーム範囲）をサーバー側で読む。
 *
 * market_areas は公開市の行だけ anon から読める（RLS）。日曜市（slug: nichiyo）の丁目だけを読む。
 * 失敗したら空配列を返す（設定が読めないことで地図が出なくなるより、既定の位置・ズームで出すほうがよい）。
 */

import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAnonClient } from "@/lib/supabase/anonClient";
import { toChomeBadgeSettings, type ChomeBadgeSetting } from "./chomeBadge";

export const CHOME_BADGE_MARKET_SLUG = "nichiyo";

const readChomeBadgeSettingsCached = unstable_cache(async (): Promise<ChomeBadgeSetting[]> => {
  const client = createAnonClient();
  if (!client) throw new Error("chome badge: anon client unavailable");
  const { data, error } = await client
    .from("market_areas")
    .select("label, badge_lat, badge_lng, badge_min_zoom, badge_max_zoom, market:markets!inner(slug)")
    .eq("market.slug", CHOME_BADGE_MARKET_SLUG);
  if (error) throw error;
  return toChomeBadgeSettings(data ?? []);
}, ["chome-badge-settings-v1"], { revalidate: 60 });

export const fetchChomeBadgeSettings = cache(async (): Promise<ChomeBadgeSetting[]> => {
  try {
    return await readChomeBadgeSettingsCached();
  } catch {
    // 失敗は例外のままキャッシュに載せない（次の表示で読み直す）。既定値は外側で返す
    return [];
  }
});
