import { addDaysToIso } from "@/lib/market/calendar";

/** 地図では選んだ開催日の終了まで。近況の公開期間とは別。 */
export function storyMapExpiry(date: string) {
  return new Date(`${addDaysToIso(date, 1)}T00:00:00+09:00`);
}
