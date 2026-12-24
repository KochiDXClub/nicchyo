import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DatabaseWithExtensions } from "@/types/database.extensions";
import { logEvent } from "@/lib/observability/log";
import { todayJstString } from "@/lib/time/jstDate";
import {
  buildOpenMeteoUrl,
  parseOpenMeteoHourly,
  splitRangeBySource,
  type MarketWeatherTarget,
} from "./weather";

type WeatherDb = Pick<SupabaseClient<DatabaseWithExtensions>, "rpc" | "from">;

export type MarketWeatherSyncResult = {
  /** 天気が未保存だった開催日（市×日）の数 */
  targets: number;
  /** 保存できた開催日の数 */
  saved: number;
  /** 取れなかった・保存できなかった開催日の数（次の実行でまた試す） */
  failed: number;
};

/** 1回の取得の待ち時間の上限 */
const FETCH_TIMEOUT_MS = 20_000;

/**
 * from〜to（JST の日付、両端を含む）の開催日のうち、天気をまだ保存していない日を Open-Meteo から取って保存する。
 * 市ごと・APIの種類ごとに期間をまとめて1回で取るので、1年分でも市1つにつき2回ほどの取得で済む。
 * 失敗した日は保存されないまま残り、次の実行で拾い直される。
 */
export async function syncMarketWeather(options: {
  db: WeatherDb;
  from: string;
  to: string;
  signal?: AbortSignal;
  today?: string;
  fetchImpl?: typeof fetch;
}): Promise<MarketWeatherSyncResult> {
  const { db, from, to, signal, today = todayJstString(), fetchImpl = fetch } = options;
  const { data, error } = await db.rpc("market_weather_targets", { p_from: from, p_to: to });
  if (error) throw error;
  const targets = (data ?? []) as MarketWeatherTarget[];

  const byMarket = new Map<string, MarketWeatherTarget[]>();
  for (const target of targets) {
    const list = byMarket.get(target.market_id) ?? [];
    list.push(target);
    byMarket.set(target.market_id, list);
  }

  const result: MarketWeatherSyncResult = { targets: targets.length, saved: 0, failed: 0 };
  for (const marketTargets of byMarket.values()) {
    const dates = marketTargets.map((target) => target.market_date).sort();
    for (const part of splitRangeBySource(dates[0], dates[dates.length - 1], today)) {
      const partTargets = marketTargets.filter((target) => target.market_date >= part.from && target.market_date <= part.to);
      if (partTargets.length === 0) continue;
      if (signal?.aborted) {
        result.failed += partTargets.length;
        continue;
      }
      const partDates = partTargets.map((target) => target.market_date);
      try {
        const { latitude, longitude } = partTargets[0];
        const url = buildOpenMeteoUrl({
          source: part.source,
          latitude,
          longitude,
          from: partDates[0],
          to: partDates[partDates.length - 1],
        });
        const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
        const response = await fetchImpl(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, cache: "no-store" });
        if (!response.ok) throw new Error(`Open-Meteo responded ${response.status}`);
        const rows = parseOpenMeteoHourly(await response.json(), partTargets, part.source);
        const savedDates = new Set(rows.map((row) => row.market_date));
        if (rows.length > 0) {
          const { error: upsertError } = await db
            .from("market_weather_hourly")
            .upsert(rows, { onConflict: "market_id,observed_at" });
          if (upsertError) throw upsertError;
        }
        result.saved += savedDates.size;
        result.failed += partTargets.length - savedDates.size;
      } catch (error) {
        // 取得の失敗（Open-Meteo 側）と保存の失敗（DB 側）を見分けられるよう、理由だけをログに残す
        logEvent("warn", "market-weather.part_failed", {
          source: part.source,
          days: partTargets.length,
          reason: typeof (error as { message?: unknown } | null)?.message === "string"
            ? (error as { message: string }).message.slice(0, 200)
            : "unknown",
        });
        result.failed += partTargets.length;
      }
    }
  }
  return result;
}
