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

export const fetchChomeBadgeSettings = cache(unstable_cache(async (): Promise<ChomeBadgeSetting[]> => {
  try {
    const client = createAnonClient();
    if (!client) return [];
    const { data, error } = await client
      .from("market_areas")
      .select("label, badge_lat, badge_lng, badge_min_zoom, badge_max_zoom, market:markets!inner(slug)")
      .eq("market.slug", CHOME_BADGE_MARKET_SLUG);
    if (error || !data) return [];
    return toChomeBadgeSettings(data);
  } catch {
    return [];
  }
}, ["chome-badge-settings-v1"], { revalidate: 60 }));
