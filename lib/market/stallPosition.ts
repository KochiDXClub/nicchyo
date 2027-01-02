import { z } from "zod";
import type { PlaceRow, ScheduleMarket } from "@/lib/market-schedule/adminTypes";

/** 区画の実際の位置の、今の記録（current_stall_positions の行）。記録が無い区画は「未確認」 */
export type StallPosition = {
  location_id: string;
  /** 記録の番号。保存するときに、読んだあとで他の人が直していないかを確かめる */
  version: number;
  latitude: number;
  longitude: number;
  /** 客に向いている面の方角（北から時計回りの度） */
  facing: number | null;
  method: "pin" | "survey";
  accuracy_m: number;
  recorded_at: string;
};

/** 区画。緯度経度は 2D で見やすく広げた位置 */
export type StallPlace = PlaceRow & { latitude: number; longitude: number; road_id: string | null; road_side: "left" | "right" | null };

export type StallPositionSheet = { market: ScheduleMarket; markets: ScheduleMarket[]; places: StallPlace[]; positions: StallPosition[] };

/** 保存の入力。範囲は DB の制約と同じ */
export const stallPositionInput = z.object({
  marketId: z.string().uuid(),
  locationId: z.string().uuid(),
  /** 画面が読んだ version。記録が無ければ null */
  expected: z.number().int().positive().nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  facing: z.number().int().min(0).max(359).nullable(),
  method: z.enum(["pin", "survey"]),
  accuracyM: z.number().positive().max(20),
});
export type StallPositionInput = z.infer<typeof stallPositionInput>;

/** record_stall_position の結果 */
export type RecordStatus = "ok" | "stale" | "missing" | "far";
