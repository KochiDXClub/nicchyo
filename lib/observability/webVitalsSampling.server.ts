import { revalidateTag, unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { isAnalyticsCollectionEnabled } from "@/lib/analytics/collectionSettings.server";
import {
  clampSampleRate,
  WEB_VITALS_SAMPLING_SETTINGS_KEY,
} from "@/lib/observability/webVitalsSampling";

export const WEB_VITALS_SAMPLING_CACHE_TAG = "web-vitals-sampling";

/** 保存されている割合（来訪者データ取得の on/off は見ない）。読み取り失敗は例外のままキャッシュしない */
const readStoredRawCached = unstable_cache(
  async (): Promise<unknown> => {
    const admin = createAdminClient();
    if (!admin) throw new Error("Web Vitals sampling settings unavailable");
    const { data, error } = await admin
      .from("system_settings")
      .select("value")
      .eq("key", WEB_VITALS_SAMPLING_SETTINGS_KEY)
      .maybeSingle();
    if (error) throw new Error("Web Vitals sampling settings unavailable");
    return data?.value ?? null;
  },
  [WEB_VITALS_SAMPLING_CACHE_TAG],
  { tags: [WEB_VITALS_SAMPLING_CACHE_TAG], revalidate: 60 },
);

/** 保存されている割合（0〜1）。未設定なら既定値 */
export async function readStoredWebVitalsSampleRate(): Promise<number> {
  const raw = await readStoredRawCached();
  const rate = raw && typeof raw === "object" ? (raw as Record<string, unknown>).rate : undefined;
  return clampSampleRate(rate);
}

/**
 * 実際に使う割合。来訪者データ取得（pageVisits）がオフのとき、または読めないときは 0（送らない・記録しない）。
 */
export async function readEffectiveWebVitalsSampleRate(): Promise<number> {
  try {
    if (!(await isAnalyticsCollectionEnabled("pageVisits"))) return 0;
    return await readStoredWebVitalsSampleRate();
  } catch {
    return 0;
  }
}

/** 割合を保存したあとに呼ぶ。次の読み取りから新しい値を使う。 */
export function revalidateWebVitalsSampling() {
  revalidateTag(WEB_VITALS_SAMPLING_CACHE_TAG, { expire: 0 });
}
