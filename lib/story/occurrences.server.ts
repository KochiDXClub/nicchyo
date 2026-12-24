import { createTypedAdminClient } from "@/lib/supabase/adminClient";
import { normalizeStatus } from "@/lib/market/calendar";
import { getStoryOccurrencePeriod, storyArchiveMonthRange, storyBrowseEnd, storyOccurrenceKey, type StoryNotice, type StoryOccurrence } from "./occurrences";

function client() {
  const db = createTypedAdminClient();
  if (!db) throw new Error("開催回データに接続できません");
  return db;
}

export async function loadStoryOccurrences({ withCounts = false, futureOnly = false, month, now = new Date() }: { withCounts?: boolean; futureOnly?: boolean; month?: string; now?: Date } = {}) {
  const db = client();
  const { today, p_from, p_to } = getStoryOccurrencePeriod(now);
  const range = month !== undefined ? storyArchiveMonthRange(month, today, storyBrowseEnd(today)) : { p_from: futureOnly ? today : p_from, p_to };
  if (!range) return { today, occurrences: [] };
  const [days, counts] = await Promise.all([
    db.rpc("story_market_occurrences", range),
    withCounts ? db.rpc("count_story_occurrence_posts", range) : null,
  ]);
  if (days.error || counts?.error) throw new Error("開催回を取得できませんでした");
  const byDay = new Map(counts?.data?.map((entry) => [storyOccurrenceKey(entry.market_id, entry.market_date), entry.post_count]));
  const occurrences = days.data.map((day): StoryOccurrence & { count: number } => ({
    marketId: day.market_id,
    marketSlug: day.market_slug,
    marketName: day.market_name,
    date: day.market_date,
    status: normalizeStatus(day.status),
    note: day.note,
    count: byDay.get(storyOccurrenceKey(day.market_id, day.market_date)) ?? 0,
  }));
  return { today, occurrences };
}

export async function loadStoryNotices(occurrence?: StoryOccurrence, now = new Date()): Promise<StoryNotice[]> {
  const db = client();
  const { p_from, p_to } = getStoryOccurrencePeriod(now);
  let query = db.from("market_events")
    .select("id,market_id,title,description,event_date,end_date,highlight_dates,start_time,end_time,location,markets!inner(is_public)")
    .eq("is_published", true)
    .eq("markets.is_public", true)
    .order("event_date", { ascending: false }).order("id");
  if (occurrence) query = query.eq("market_id", occurrence.marketId);
  const from = occurrence?.date ?? p_from;
  const through = occurrence?.date ?? p_to;
  const { data, error } = await query.lte("event_date", through)
    .or(`end_date.gte.${from},and(end_date.is.null,event_date.gte.${from})`)
    .limit(100);
  if (error) throw new Error("お知らせを取得できませんでした");
  return data.map(({ markets: _market, ...notice }) => notice);
}
