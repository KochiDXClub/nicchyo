/**
 * 表示速度（Web Vitals）の計測データの形・評価・整形。
 *
 * ブラウザ（components/WebVitalsReporter.tsx）→ /api/analytics/web-vitals → web_vitals_samples。
 * 送られてきた値はサーバーで必ずここを通して作り直す（範囲外・不正な値は捨てる）。
 * 個人を識別する値は持たない。パスはクエリなしで、トークン入り（/claim /join）は記録しない。
 */

import { isSecretTokenPath, toTrackedPath } from "@/lib/analytics/secretPaths";

export const WEB_VITAL_METRICS = ["LCP", "INP", "FCP", "TTFB", "CLS"] as const;
export type WebVitalMetric = (typeof WEB_VITAL_METRICS)[number];

export type WebVitalRating = "good" | "needs-improvement" | "poor";

/**
 * Google の公開閾値。good 以下なら good、poor を超えれば poor、その間は needs-improvement。
 * LCP・INP・FCP・TTFB は ms、CLS は無次元。
 */
export const WEB_VITAL_THRESHOLDS: Record<WebVitalMetric, { good: number; poor: number }> = {
  LCP: { good: 2500, poor: 4000 },
  INP: { good: 200, poor: 500 },
  FCP: { good: 1800, poor: 3000 },
  TTFB: { good: 800, poor: 1800 },
  CLS: { good: 0.1, poor: 0.25 },
};

// 1 件の値の上限。これを超えるものは計測の誤りとして捨てる
const MAX_VALUE: Record<WebVitalMetric, number> = {
  LCP: 60000,
  INP: 60000,
  FCP: 60000,
  TTFB: 60000,
  CLS: 10,
};

const MAX_PATH = 200;

export function rateWebVital(metric: WebVitalMetric, value: number): WebVitalRating {
  const threshold = WEB_VITAL_THRESHOLDS[metric];
  if (value <= threshold.good) return "good";
  if (value > threshold.poor) return "poor";
  return "needs-improvement";
}

export type WebVitalValues = Partial<Record<WebVitalMetric, number>>;

export type WebVitalsReport = {
  path: string;
  values: WebVitalValues;
};

/** クエリ・ハッシュを外したパス。記録しないものは null */
export function sanitizeWebVitalsPath(input: unknown): string | null {
  if (typeof input !== "string" || !input.startsWith("/") || input.startsWith("/api")) return null;
  const path = toTrackedPath(input).split(/[?#]/)[0] ?? "";
  if (!path || path.length > MAX_PATH || isSecretTokenPath(path)) return null;
  return path;
}

/**
 * 送られてきた JSON を検証して作り直す。形が違うものは null（呼び出し側は 400）。
 * 値が範囲外の指標は捨て、残った値が 1 つもなければ values は空になる（呼び出し側は記録しない）。
 */
export function parseWebVitalsReport(input: unknown): WebVitalsReport | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const path = sanitizeWebVitalsPath(raw.path);
  if (path === null) return null;
  if (!raw.values || typeof raw.values !== "object") return null;

  const source = raw.values as Record<string, unknown>;
  const values: WebVitalValues = {};
  for (const metric of WEB_VITAL_METRICS) {
    const value = source[metric];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_VALUE[metric]) {
      values[metric] = value;
    }
  }
  return { path, values };
}

/** 数値の表示。ms は整数、CLS は小数第 3 位まで */
export function formatWebVitalValue(metric: WebVitalMetric, value: number): string {
  if (metric === "CLS") return value.toFixed(3);
  return `${Math.round(value).toLocaleString("ja-JP")} ms`;
}

export const WEB_VITAL_LABELS: Record<WebVitalMetric, { name: string; description: string }> = {
  LCP: { name: "LCP（最大描画）", description: "一番大きな要素が表示されるまで" },
  INP: { name: "INP（操作への反応）", description: "タップ・クリックへの反応の遅さ（最大値で近似）" },
  FCP: { name: "FCP（初回描画）", description: "最初の文字や画像が出るまで" },
  TTFB: { name: "TTFB（最初の応答）", description: "サーバーが最初の返事を返すまで" },
  CLS: { name: "CLS（レイアウトのずれ）", description: "表示中に画面がずれた量" },
};
