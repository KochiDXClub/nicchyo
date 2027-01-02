import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readScheduleData, readScheduleRows } from "@/lib/market-schedule/read.server";
import { readPublicScheduleRollout } from "@/lib/market-schedule/rollout.server";
import { readMeasurements } from "@/lib/market-schedule/stalls.server";
import { logEvent } from "@/lib/observability/log";
import { buildDaySnapshot, isHeld, type SnapshotInput, type SnapshotPlace, type SnapshotVendor } from "./daySnapshot";

export type DaySnapshotResult = {
  /** まだ写しの無い開催日（市×日）の数 */
  targets: number;
  saved: number;
  /** 出店が1件も分からず、保存しなかった開催日の数（次の実行でまた試す） */
  empty: number;
  failed: number;
};

type Occurrence = { market_id: string; market_date: string; status: string };

/** 開催日のうち、写しがまだ無い日。recapture のときは、写しがある日も返す */
async function readTargets(db: SupabaseClient, from: string, to: string, recapture: boolean): Promise<Occurrence[]> {
  const [occurrences, markets, saved] = await Promise.all([
    db.rpc("story_market_occurrences", { p_from: from, p_to: to }),
    db.from("markets").select("id,weekday"),
    db.from("market_day_snapshots").select("market_id,market_date").gte("market_date", from).lte("market_date", to),
  ]);
  const error = occurrences.error ?? markets.error ?? saved.error;
  if (error) throw error;
  const weekdays = new Map((markets.data ?? []).map((market) => [market.id as string, market.weekday as number]));
  const done = new Set((saved.data ?? []).map((row) => `${row.market_id}:${row.market_date}`));
  return ((occurrences.data ?? []) as Occurrence[]).filter(({ market_id, market_date, status }) => {
    const weekday = weekdays.get(market_id);
    return weekday !== undefined && isHeld({ weekday }, market_date, status) && (recapture || !done.has(`${market_id}:${market_date}`));
  });
}

/**
 * from〜to（JST の日付、両端を含む）の開催日の出店を写して保存する。
 * 店名・位置・商品は実行した時点の値になるので、開催日の夕方に動かす。
 * 失敗した日は保存されないまま残り、次の実行で拾い直される。
 */
export async function saveDaySnapshots({ db, anon, from, to, recapture = false, signal }: {
  db: SupabaseClient;
  /** 来訪者に見える店だけを読むための、ログインしていない側のクライアント */
  anon: SupabaseClient;
  from: string;
  to: string;
  recapture?: boolean;
  signal?: AbortSignal;
}): Promise<DaySnapshotResult> {
  const targets = await readTargets(db, from, to, recapture);
  const result: DaySnapshotResult = { targets: targets.length, saved: 0, empty: 0, failed: 0 };
  if (targets.length === 0) return result;

  const [scheduleEnabled, vendors, places, products] = await Promise.all([
    readPublicScheduleRollout(),
    readScheduleRows(anon, "vendors", "id,shop_name,category_id,closed_dates", ["id"]) as unknown as Promise<SnapshotVendor[]>,
    readScheduleRows(db, "market_locations", "id,area_id,road_side", ["id"]) as unknown as Promise<SnapshotPlace[]>,
    readScheduleRows(db, "products", "id,vendor_id,name,sort_order,price", ["id"]) as unknown as Promise<SnapshotInput["products"]>,
  ]);

  // 公開中の店が0件になるのは読み取りの権限などが壊れたとき。成功扱いにすると、気づかないまま記録を失う
  if (vendors.length === 0) throw new Error("No visible vendors");

  for (const target of targets) {
    if (signal?.aborted) {
      result.failed += 1;
      continue;
    }
    const { market_id: marketId, market_date: date } = target;
    try {
      const [schedule, measurements, answers] = await Promise.all([
        readScheduleData(db, { marketId }),
        readMeasurements(db, marketId),
        db.from("vendor_market_attendance").select("vendor_id,will_attend").eq("market_id", marketId).eq("market_date", date),
      ]);
      if (answers.error) throw answers.error;
      if (!schedule.market) throw new Error("market not found");
      const shops = buildDaySnapshot({
        market: schedule.market, date, marketStatus: target.status, schedule, scheduleEnabled,
        vendors, places, products, measurements,
        responses: new Map((answers.data ?? []).map((row) => [row.vendor_id as string, row.will_attend as boolean])),
      });
      if (shops.length === 0) {
        logEvent("warn", "market-day-snapshots.day_empty", { marketId, date });
        result.empty += 1;
        continue;
      }
      const { data, error } = await db.rpc("save_market_day_snapshot", {
        p_market: marketId, p_date: date, p_recapture: recapture, p_shops: shops,
      });
      if (error) throw error;
      // null は、同時に動いた別の実行が先に保存した場合
      if (data !== null) result.saved += 1;
    } catch (error) {
      logEvent("warn", "market-day-snapshots.day_failed", {
        marketId, date,
        reason: typeof (error as { message?: unknown } | null)?.message === "string"
          ? (error as { message: string }).message.slice(0, 200)
          : "unknown",
      });
      result.failed += 1;
    }
  }
  return result;
}
