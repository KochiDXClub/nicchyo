/**
 * 表示速度の集計（web_vitals_summary / web_vitals_by_path の結果）を画面用に整える。
 * 集計そのもの（p75）は DB 側で行う。ここは並べ方・評価・期間の計算だけ。
 */

import { addDaysToDateString } from "@/lib/time/jstDate";
import {
  rateWebVital,
  WEB_VITAL_METRICS,
  type WebVitalMetric,
  type WebVitalRating,
} from "@/lib/observability/webVitals";

export type MetricSummaryRow = { metric: string; samples: number; p75: number };
export type PathMetricRow = { path: string; metric: string; samples: number; p75: number };

export type MetricSummary = {
  metric: WebVitalMetric;
  samples: number;
  p75: number | null;
  rating: WebVitalRating | null;
};

export type PathTableRow = {
  path: string;
  samples: number;
  values: Partial<Record<WebVitalMetric, { p75: number; samples: number; rating: WebVitalRating }>>;
};

function isWebVitalMetric(value: string): value is WebVitalMetric {
  return (WEB_VITAL_METRICS as readonly string[]).includes(value);
}

/** 指標の順（LCP・INP・FCP・TTFB・CLS）に並べ、データの無い指標は p75 を null にする */
export function buildMetricSummaries(rows: MetricSummaryRow[]): MetricSummary[] {
  return WEB_VITAL_METRICS.map((metric) => {
    const row = rows.find((candidate) => candidate.metric === metric);
    if (!row || !Number.isFinite(row.p75)) return { metric, samples: row?.samples ?? 0, p75: null, rating: null };
    return { metric, samples: row.samples, p75: row.p75, rating: rateWebVital(metric, row.p75) };
  });
}

/**
 * パスごとの表（表示回数の多い順）。1 行 = 1 パス、列 = 指標ごとの p75。
 * samples は、そのパスで最も多く測れた指標の件数（ページ表示の目安）。
 */
export function buildPathTable(rows: PathMetricRow[]): PathTableRow[] {
  const byPath = new Map<string, PathTableRow>();
  for (const row of rows) {
    if (!isWebVitalMetric(row.metric) || !Number.isFinite(row.p75)) continue;
    const entry = byPath.get(row.path) ?? { path: row.path, samples: 0, values: {} };
    entry.values[row.metric] = { p75: row.p75, samples: row.samples, rating: rateWebVital(row.metric, row.p75) };
    entry.samples = Math.max(entry.samples, row.samples);
    byPath.set(row.path, entry);
  }
  return [...byPath.values()].sort((a, b) => b.samples - a.samples || a.path.localeCompare(b.path));
}

/** 今日（JST）を含む直近 days 日の範囲。両端を含む */
export function recentDateRange(todayJst: string, days: number): { from: string; to: string } {
  const span = Math.max(1, Math.floor(days));
  return { from: addDaysToDateString(todayJst, -(span - 1)), to: todayJst };
}
