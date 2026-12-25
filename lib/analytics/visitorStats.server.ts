/**
 * 訪問者数を数える（サーバー側）
 *
 * /about と /support が同じ数字を出すので、取り方をここに置く。
 * 取れなかったときは null を返し、呼び出し側で「集計中」として扱う。
 * 数字が出ないことよりページが落ちることの方が困るので、失敗は握りつぶす。
 */

import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { todayJstString } from "@/lib/time/jstDate";

/** 日曜市は日曜開催なので、週は月曜はじまりで数える */
function getWeekStartIso(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const day = date.getUTCDay();
  const shift = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + shift);
  return date.toISOString().slice(0, 10);
}

/** その月の1日 */
function getMonthStartIso(isoDate: string) {
  return `${isoDate.slice(0, 7)}-01`;
}

function hasSupabaseEnv() {
  return (
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    )
  );
}

/** 期間を指定して合計する。範囲の両端を含む */
async function sumVisitors(fromIso: string, toIso: string): Promise<number | null> {
  if (!hasSupabaseEnv()) return null;

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    const { data, error } = await supabase
      .from("web_visitor_stats")
      .select("visitor_count")
      .gte("visit_date", fromIso)
      .lte("visit_date", toIso);

    if (error || !Array.isArray(data)) return null;

    return data.reduce(
      (sum, row) => sum + (typeof row.visitor_count === "number" ? row.visitor_count : 0),
      0
    );
  } catch (error) {
    // cookies() が投げる「動的に描く」合図は Next.js に返す（握りつぶすとビルドでエラーのログが出る）
    unstable_rethrow(error);
    console.warn("[visitorStats] 訪問者数の取得に失敗しました:", error);
    return null;
  }
}

/** 今週（月曜〜今日）の訪問者数。取れなければ null */
export async function fetchWeeklyVisitors(): Promise<number | null> {
  const todayIso = todayJstString();
  return sumVisitors(getWeekStartIso(todayIso), todayIso);
}

/**
 * 今月（1日〜今日）の訪問者数。取れなければ null。
 *
 * 月の途中では当然その時点までの数になる。
 */
export async function fetchMonthlyVisitors(): Promise<number | null> {
  const todayIso = todayJstString();
  return sumVisitors(getMonthStartIso(todayIso), todayIso);
}
