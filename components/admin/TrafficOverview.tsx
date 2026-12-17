/**
 * アクセス推移・滞在時間・URL別集計
 *
 * もともと管理者ダッシュボードに置かれていたが、ダッシュボードは
 * 「今やること」を示す入口に役割を絞ったため、分析はこちらへ集約した。
 * アナリティクスページから読み込むサーバーコンポーネント。
 * 面は AdminPanel（docs/ADMIN_UI.md）。AdminPage の本文に直接並べる。
 */

import { createAdminClient } from "@/lib/supabase/adminClient";
import { cookies } from "next/headers";
import TrafficChartCard, {
  TrafficLegend,
  type TrafficGranularity,
  type TrafficPoint,
} from "@/components/admin/TrafficChartCard";
import { AdminPanel } from "@/components/admin/AdminSection";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { createClient } from "@/utils/supabase/server";
import { isAdmin } from "@/lib/auth/permissions";
import { addDaysToDateString, monthStartJstString, todayJstString } from "@/lib/time/jstDate";

// 棒グラフの色（docs/ADMIN_UI.md：管理画面の主色はインク。出店者は葉の濃い緑で見分ける）
const OVERALL_BAR_CLASS = "bg-nicchyo-ink";
const VENDOR_BAR_CLASS = "bg-leaf-deep";

type DurationPoint = {
  date: string;
  averageMinutes: number;
  vendorAverageMinutes: number;
};

type PageAnalyticsRow = {
  visit_date: string;
  visitor_key: string;
  path: string;
  duration_seconds: number | null;
  user_role: string | null;
};

// 長期の推移は visitor_key を含まない日次サマリーで扱う
type DailySummaryRow = {
  visit_date: string;
  unique_visitors: number;
  vendor_unique_visitors: number;
};

type DailyCountPoint = {
  visit_date: string;
  count: number;
};

type UrlSummary = {
  path: string;
  visitors: number;
  averageMinutes: number;
  totalMinutes: number;
};


function formatShortDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
  }).format(date);
}

function formatMonthLabel(value: string) {
  const date = new Date(`${value}-01T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
  }).format(date) + "月";
}

function formatYearLabel(year: number) {
  return `${year}年`;
}

function formatMinutes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0.0分";
  return `${value.toFixed(1)}分`;
}

function buildVisitorDailyDurationMap(rows: PageAnalyticsRow[]) {
  const byDate = new Map<string, Map<string, number>>();

  for (const row of rows) {
    if (!row.visit_date || !row.visitor_key) continue;
    if (isAdmin(row.user_role)) continue;
    const duration = typeof row.duration_seconds === "number" ? row.duration_seconds : 0;
    const visitorMap = byDate.get(row.visit_date) ?? new Map<string, number>();
    visitorMap.set(row.visitor_key, (visitorMap.get(row.visitor_key) ?? 0) + duration);
    byDate.set(row.visit_date, visitorMap);
  }

  return byDate;
}

function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function toMonthKey(date: Date) {
  return date.toISOString().slice(0, 7);
}

function getStartOfWeek(date: Date) {
  const result = new Date(date);
  const day = result.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  result.setUTCDate(result.getUTCDate() + diff);
  return result;
}

function formatWeekLabel(startIso: string) {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  return `${new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  }).format(start)}-${new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  }).format(end)}`;
}

// 日次ユニーク数の系列から粒度別の推移を組み立てる。
// 週・月・年は「日次ユニークの合計（延べ）」であり、期間内の重複排除はしない
// （行レベルの visitor_key を長期保存しないためのトレードオフ）。
function buildTrafficSeries(
  points: DailyCountPoint[],
  now: Date
) {
  const normalizedPoints = points.filter((point) => point.visit_date);
  const periodVisitors = {
    day: new Map<string, number>(),
    week: new Map<string, number>(),
    month: new Map<string, number>(),
    year: new Map<string, number>(),
  } satisfies Record<TrafficGranularity, Map<string, number>>;

  for (const point of normalizedPoints) {
    const date = new Date(`${point.visit_date}T00:00:00Z`);
    const dayKey = point.visit_date;
    const weekKey = toIsoDate(getStartOfWeek(date));
    const monthKey = toMonthKey(date);
    const yearKey = String(date.getUTCFullYear());
    const keys: Record<TrafficGranularity, string> = {
      day: dayKey,
      week: weekKey,
      month: monthKey,
      year: yearKey,
    };

    (Object.keys(keys) as TrafficGranularity[]).forEach((granularity) => {
      const map = periodVisitors[granularity];
      map.set(keys[granularity], (map.get(keys[granularity]) ?? 0) + point.count);
    });
  }

  const daySeries: TrafficPoint[] = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    date.setUTCDate(date.getUTCDate() - (6 - index));
    const key = toIsoDate(date);
    return {
      key,
      label: formatShortDate(key),
      value: periodVisitors.day.get(key) ?? 0,
    };
  });

  const weekSeries: TrafficPoint[] = Array.from({ length: 8 }, (_, index) => {
    const currentWeekStart = getStartOfWeek(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
    currentWeekStart.setUTCDate(currentWeekStart.getUTCDate() - (7 * (7 - index)));
    const key = toIsoDate(currentWeekStart);
    return {
      key,
      label: formatWeekLabel(key),
      value: periodVisitors.week.get(key) ?? 0,
    };
  });

  const monthSeries: TrafficPoint[] = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (11 - index), 1));
    const key = toMonthKey(date);
    return {
      key,
      label: formatMonthLabel(key),
      value: periodVisitors.month.get(key) ?? 0,
    };
  });

  const yearSeries: TrafficPoint[] = Array.from({ length: 5 }, (_, index) => {
    const year = now.getUTCFullYear() - (4 - index);
    const key = String(year);
    return {
      key,
      label: formatYearLabel(year),
      value: periodVisitors.year.get(key) ?? 0,
    };
  });

  return {
    day: daySeries,
    week: weekSeries,
    month: monthSeries,
    year: yearSeries,
  } satisfies Record<TrafficGranularity, TrafficPoint[]>;
}

export async function TrafficOverview() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const adminReadClient = createAdminClient();
  const dataClient = adminReadClient ?? supabase;

  const now = new Date();
  // visit_date は JST で記録されるため、集計の基準日も JST に揃える
  const todayIso = todayJstString(now);
  const monthStart = monthStartJstString(now);
  const weeklyStartIso = addDaysToDateString(todayIso, -6);
  const jstTodayUtcMidnight = new Date(`${todayIso}T00:00:00Z`);
  // 生ログ（web_page_analytics）は35日で削除されるため、訪問者単位の計算はこの窓の中だけで行う
  const rawWindowStart = weeklyStartIso < monthStart ? weeklyStartIso : monthStart;
  const yearlyAnalyticsStart = `${Number(todayIso.slice(0, 4)) - 4}-01-01`;

  const [dailySummariesResult, recentRawResult, pageAnalyticsResult, latestPageVisitDateResult] =
    await Promise.all([
      dataClient
        .from("web_page_daily_summaries")
        .select("visit_date, unique_visitors, vendor_unique_visitors")
        .gte("visit_date", yearlyAnalyticsStart)
        .lte("visit_date", todayIso),
      dataClient
        .from("web_page_analytics")
        .select("visit_date, visitor_key, path, duration_seconds, user_role")
        .gte("visit_date", rawWindowStart)
        .lte("visit_date", todayIso),
      dataClient
        .from("web_page_analytics")
        .select("visit_date, visitor_key, path, duration_seconds, user_role")
        .eq("visit_date", todayIso)
        .order("created_at", { ascending: false }),
      dataClient
        .from("web_page_analytics")
        .select("visit_date")
        .order("visit_date", { ascending: false })
        .limit(1),
    ]);

  const pageAnalytics = Array.isArray(pageAnalyticsResult.data)
    ? (pageAnalyticsResult.data as PageAnalyticsRow[])
    : [];
  const dailySummaries = Array.isArray(dailySummariesResult.data)
    ? (dailySummariesResult.data as DailySummaryRow[])
    : [];
  const recentRawRows = Array.isArray(recentRawResult.data)
    ? (recentRawResult.data as PageAnalyticsRow[])
    : [];
  const latestAnalyticsDate =
    Array.isArray(latestPageVisitDateResult.data) &&
    latestPageVisitDateResult.data[0] &&
    typeof latestPageVisitDateResult.data[0].visit_date === "string"
      ? latestPageVisitDateResult.data[0].visit_date
      : null;
  let latestDayPageAnalytics = pageAnalytics;
  if (latestDayPageAnalytics.length === 0 && latestAnalyticsDate && latestAnalyticsDate !== todayIso) {
    const latestDayAnalyticsResult = await dataClient
      .from("web_page_analytics")
      .select("visit_date, visitor_key, path, duration_seconds, user_role")
      .eq("visit_date", latestAnalyticsDate)
      .order("created_at", { ascending: false });
    latestDayPageAnalytics = Array.isArray(latestDayAnalyticsResult.data)
      ? (latestDayAnalyticsResult.data as PageAnalyticsRow[])
      : [];
  }

  // 日次カウント: サマリーを基礎に、未集計の直近日（当日など）は生ログで上書きする
  const allDailyCounts = new Map<string, number>();
  const vendorDailyCounts = new Map<string, number>();
  for (const row of dailySummaries) {
    allDailyCounts.set(row.visit_date, row.unique_visitors);
    vendorDailyCounts.set(row.visit_date, row.vendor_unique_visitors);
  }
  const rawAllVisitors = new Map<string, Set<string>>();
  const rawVendorVisitors = new Map<string, Set<string>>();
  for (const row of recentRawRows) {
    if (!row.visit_date || !row.visitor_key) continue;
    if (!isAdmin(row.user_role)) {
      const visitors = rawAllVisitors.get(row.visit_date) ?? new Set<string>();
      visitors.add(row.visitor_key);
      rawAllVisitors.set(row.visit_date, visitors);
    }
    if (row.user_role === "vendor") {
      const visitors = rawVendorVisitors.get(row.visit_date) ?? new Set<string>();
      visitors.add(row.visitor_key);
      rawVendorVisitors.set(row.visit_date, visitors);
    }
  }
  for (const [date, visitors] of rawAllVisitors) {
    allDailyCounts.set(date, visitors.size);
    vendorDailyCounts.set(date, rawVendorVisitors.get(date)?.size ?? 0);
  }
  const toDailyCountPoints = (counts: Map<string, number>): DailyCountPoint[] =>
    Array.from(counts.entries()).map(([visit_date, count]) => ({ visit_date, count }));
  const trafficSeriesByGranularity = buildTrafficSeries(
    toDailyCountPoints(allDailyCounts),
    jstTodayUtcMidnight
  );
  const vendorTrafficSeriesByGranularity = buildTrafficSeries(
    toDailyCountPoints(vendorDailyCounts),
    jstTodayUtcMidnight
  );

  const weeklyDurationRows = recentRawRows.filter(
    (row) => row.visit_date >= weeklyStartIso && row.visit_date <= todayIso
  );
  const visitorDailyDurationMap = buildVisitorDailyDurationMap(weeklyDurationRows);
  const vendorVisitorDailyDurationMap = buildVisitorDailyDurationMap(
    weeklyDurationRows.filter((row) => row.user_role === "vendor")
  );

  const durationSeries: DurationPoint[] = Array.from({ length: 7 }, (_, index) => {
    const iso = addDaysToDateString(weeklyStartIso, index);
    const visitorDurations = Array.from((visitorDailyDurationMap.get(iso) ?? new Map()).values());
    const totalDuration = visitorDurations.reduce((sum, value) => sum + value, 0);
    const vendorDurations = Array.from((vendorVisitorDailyDurationMap.get(iso) ?? new Map()).values());
    const vendorTotalDuration = vendorDurations.reduce((sum, value) => sum + value, 0);
    return {
      date: iso,
      averageMinutes:
        visitorDurations.length > 0 ? totalDuration / visitorDurations.length / 60 : 0,
      vendorAverageMinutes:
        vendorDurations.length > 0 ? vendorTotalDuration / vendorDurations.length / 60 : 0,
    };
  });

  const durationMax = Math.max(
    ...durationSeries.flatMap((item) => [item.averageMinutes, item.vendorAverageMinutes]),
    1
  );
  const allVisitorTotals = Array.from(visitorDailyDurationMap.values()).flatMap((visitorMap) =>
    Array.from(visitorMap.values())
  );
  const weeklyDurationTotal = allVisitorTotals.reduce((sum, value) => sum + value, 0);
  const webAverageStayMinutes =
    allVisitorTotals.length > 0 ? weeklyDurationTotal / allVisitorTotals.length / 60 : 0;

  const nonAdminPageAnalytics = latestDayPageAnalytics.filter((row) => !isAdmin(row.user_role));
  const todayUrlMap = new Map<string, Map<string, number>>();
  for (const row of nonAdminPageAnalytics) {
    const path = row.path || "/";
    const visitors = todayUrlMap.get(path) ?? new Map<string, number>();
    visitors.set(
      row.visitor_key,
      (visitors.get(row.visitor_key) ?? 0) +
        (typeof row.duration_seconds === "number" ? row.duration_seconds : 0)
    );
    todayUrlMap.set(path, visitors);
  }

  const urlSummaries: UrlSummary[] = Array.from(todayUrlMap.entries())
    .map(([path, visitors]) => {
      const visitorDurations = Array.from(visitors.values());
      const totalSeconds = visitorDurations.reduce((sum, value) => sum + value, 0);
      return {
        path,
        visitors: visitors.size,
        averageMinutes: visitors.size > 0 ? totalSeconds / visitors.size / 60 : 0,
        totalMinutes: totalSeconds / 60,
      };
    })
    .sort((a, b) => {
      if (b.visitors !== a.visitors) return b.visitors - a.visitors;
      return b.totalMinutes - a.totalMinutes;
    })
    .slice(0, 12);

  return (
    <>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <TrafficChartCard
          title="サイト全体の訪問者推移"
          legendLabel="全体"
          dotClassName={OVERALL_BAR_CLASS}
          barClassName={OVERALL_BAR_CLASS}
          seriesByGranularity={trafficSeriesByGranularity}
        />

        <TrafficChartCard
          title="出店者ロールの訪問者推移"
          legendLabel="出店者のみ"
          dotClassName={VENDOR_BAR_CLASS}
          barClassName={VENDOR_BAR_CLASS}
          seriesByGranularity={vendorTrafficSeriesByGranularity}
        />

        <AdminPanel
          as="section"
          title="日別の平均滞在時間"
          description={`${formatShortDate(durationSeries[0]?.date ?? todayIso)}〜${formatShortDate(durationSeries[durationSeries.length - 1]?.date ?? todayIso)}・平均 ${formatMinutes(webAverageStayMinutes)}`}
          actions={
            <TrafficLegend
              items={[
                { label: "全体", dotClassName: OVERALL_BAR_CLASS },
                { label: "出店者のみ", dotClassName: VENDOR_BAR_CLASS },
              ]}
            />
          }
        >
          <div className="flex gap-2">
            {/* Y軸 */}
            <div className="flex h-44 w-10 shrink-0 flex-col-reverse justify-between text-right">
              {Array.from(new Set([0, Math.ceil(durationMax / 2), Math.ceil(durationMax)])).map((tick) => (
                <span key={tick} className="text-xs leading-none tabular-nums text-nicchyo-ink/70">
                  {tick > 0 ? `${tick}分` : "0"}
                </span>
              ))}
            </div>

            {/* グラフ本体 */}
            <div className="min-w-0 flex-1">
              <div className="flex h-44 items-end gap-1 border-b border-line sm:gap-2">
                {durationSeries.map((item) => (
                  <div key={item.date} className="flex h-full min-w-0 flex-1 items-end gap-0.5">
                    <div className="flex h-full flex-1 flex-col justify-end">
                      <div
                        className={`w-full rounded-t ${OVERALL_BAR_CLASS}`}
                        style={{
                          height: `${Math.max((item.averageMinutes / durationMax) * 100, item.averageMinutes > 0 ? 5 : 0)}%`,
                        }}
                      />
                    </div>
                    <div className="flex h-full flex-1 flex-col justify-end">
                      <div
                        className={`w-full rounded-t ${VENDOR_BAR_CLASS}`}
                        style={{
                          height: `${Math.max((item.vendorAverageMinutes / durationMax) * 100, item.vendorAverageMinutes > 0 ? 5 : 0)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              {/* X軸ラベル */}
              <div className="mt-1.5 flex gap-1 sm:gap-2">
                {durationSeries.map((item) => (
                  <div key={item.date} className="min-w-0 flex-1 text-center text-xs tabular-nums text-nicchyo-ink/70">
                    <span className="sm:hidden">{Number(item.date.slice(8))}</span>
                    <span className="hidden sm:inline">{formatShortDate(item.date)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </AdminPanel>
      </div>

      <div className="space-y-3">
        <AdminPanel
          as="section"
          title="URL別の来訪者数と滞在時間"
          description={`対象日: ${formatShortDate(latestDayPageAnalytics[0]?.visit_date ?? todayIso)}`}
          padding={urlSummaries.length === 0 ? "md" : "none"}
        >
          {urlSummaries.length === 0 ? (
            <AdminNotice>まだ URL 別の滞在データはありません。</AdminNotice>
          ) : (
            <>
              {/* PC 幅：列に並べた表 */}
              <div className="hidden sm:block">
                <table className="w-full table-fixed text-left text-sm">
                  <thead className="border-b border-line text-xs text-nicchyo-ink/70">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-medium">URL</th>
                      <th scope="col" className="w-28 whitespace-nowrap px-5 py-3 text-right font-medium">来訪者数</th>
                      <th scope="col" className="w-28 whitespace-nowrap px-5 py-3 text-right font-medium">平均滞在</th>
                      <th scope="col" className="w-28 whitespace-nowrap px-5 py-3 text-right font-medium">合計滞在</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-nicchyo-ink/80">
                    {urlSummaries.map((item) => (
                      <tr key={item.path}>
                        <th scope="row" className="truncate px-5 py-3 font-medium text-nicchyo-ink">
                          {item.path}
                        </th>
                        <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">{item.visitors}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">{formatMinutes(item.averageMinutes)}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">{formatMinutes(item.totalMinutes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* スマホ幅：URL ごとに縦に読む */}
              <ul className="divide-y divide-line sm:hidden" aria-label="URL別の来訪者数と滞在時間">
                {urlSummaries.map((item) => (
                  <li key={item.path} className="space-y-2 px-5 py-3">
                    <p className="break-all text-sm font-medium text-nicchyo-ink">{item.path}</p>
                    <dl className="grid grid-cols-3 gap-2 text-sm">
                      <div className="min-w-0">
                        <dt className="text-xs text-nicchyo-ink/70">来訪者数</dt>
                        <dd className="tabular-nums text-nicchyo-ink">{item.visitors}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs text-nicchyo-ink/70">平均滞在</dt>
                        <dd className="tabular-nums text-nicchyo-ink">{formatMinutes(item.averageMinutes)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs text-nicchyo-ink/70">合計滞在</dt>
                        <dd className="tabular-nums text-nicchyo-ink">{formatMinutes(item.totalMinutes)}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )}
        </AdminPanel>

        <p className="text-xs text-nicchyo-ink/70">
          滞在時間と URL 別集計は、ページ離脱時に記録されるアクセスログをもとに集計しています。
        </p>
      </div>
    </>
  );
}
