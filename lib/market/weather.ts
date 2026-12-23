/**
 * 開催日の市の場所の天気を Open-Meteo から取って、保存する行に直す（純粋な処理だけ）。
 * 取得と保存は weather.server.ts。
 *
 * - 予報API（api.open-meteo.com）は過去およそ3か月まで、その日の予報モデルの値を返す。直近の日に使う
 * - 過去API（archive-api.open-meteo.com）は再解析の値で、5日ほど遅れて揃う。古い日に使う
 * どちらも鍵は要らない（非商用の無料枠）。データは CC BY 4.0 なので、画面に出すときは出典を書く。
 */
import { addDaysToDateString } from "@/lib/time/jstDate";

export type MarketWeatherSource = "open-meteo-forecast" | "open-meteo-archive";

/** 記録する時間帯（JST の時）。日曜市は朝5時台から夕方まで開いているので、5時〜18時台の14時間を持つ */
export const MARKET_WEATHER_HOURS: readonly number[] = Array.from({ length: 14 }, (_, i) => 5 + i);

/** これより古い日は過去API（再解析）で取る。再解析は5日ほど遅れて揃うので、それより新しい日は予報APIで取る */
export const ARCHIVE_AFTER_DAYS = 7;

/** 一度に埋める期間の上限（DB の market_weather_targets と同じ）。 */
export const MAX_RANGE_DAYS = 366;

const HOURLY_VARIABLES = [
  "temperature_2m",
  "relative_humidity_2m",
  "precipitation",
  "cloud_cover",
  "weather_code",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "shortwave_radiation",
] as const;

type HourlyVariable = (typeof HOURLY_VARIABLES)[number];

export type MarketWeatherTarget = {
  market_id: string;
  market_date: string;
  latitude: number;
  longitude: number;
};

export type MarketWeatherRow = {
  market_id: string;
  market_date: string;
  observed_at: string;
  latitude: number;
  longitude: number;
  temperature_c: number | null;
  relative_humidity_pct: number | null;
  precipitation_mm: number | null;
  cloud_cover_pct: number | null;
  weather_code: number | null;
  wind_speed_ms: number | null;
  wind_direction_deg: number | null;
  wind_gust_ms: number | null;
  shortwave_radiation_wm2: number | null;
  source: MarketWeatherSource;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD として正しい暦の日付か */
export function isDateString(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

/** from〜to の日数（両端を含まない差）。 */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** その日の値をどちらのAPIで取るか。today は JST の今日。 */
export function chooseWeatherSource(date: string, today: string): MarketWeatherSource {
  return daysBetween(date, today) > ARCHIVE_AFTER_DAYS ? "open-meteo-archive" : "open-meteo-forecast";
}

/** 期間を、APIの種類が変わる日で2つまでに分ける（同じ種類の連続した期間ごとに1回だけ取るため）。 */
export function splitRangeBySource(from: string, to: string, today: string): { from: string; to: string; source: MarketWeatherSource }[] {
  const lastArchive = addDaysToDateString(today, -(ARCHIVE_AFTER_DAYS + 1));
  if (to <= lastArchive) return [{ from, to, source: "open-meteo-archive" }];
  if (from > lastArchive) return [{ from, to, source: "open-meteo-forecast" }];
  return [
    { from, to: lastArchive, source: "open-meteo-archive" },
    { from: addDaysToDateString(lastArchive, 1), to, source: "open-meteo-forecast" },
  ];
}

export function buildOpenMeteoUrl(params: {
  source: MarketWeatherSource;
  latitude: number;
  longitude: number;
  from: string;
  to: string;
}): string {
  const base = params.source === "open-meteo-archive"
    ? "https://archive-api.open-meteo.com/v1/archive"
    : "https://api.open-meteo.com/v1/forecast";
  const query = new URLSearchParams({
    latitude: params.latitude.toFixed(5),
    longitude: params.longitude.toFixed(5),
    hourly: HOURLY_VARIABLES.join(","),
    wind_speed_unit: "ms",
    timezone: "Asia/Tokyo",
    timeformat: "unixtime",
    start_date: params.from,
    end_date: params.to,
  });
  return `${base}?${query.toString()}`;
}

type OpenMeteoHourly = { time: number[] } & Partial<Record<HourlyVariable, (number | null)[]>>;

const JST_OFFSET_SECONDS = 9 * 3600;

function jstDateAndHour(unixSeconds: number): { date: string; hour: number } {
  const shifted = new Date((unixSeconds + JST_OFFSET_SECONDS) * 1000);
  return { date: shifted.toISOString().slice(0, 10), hour: shifted.getUTCHours() };
}

function numberAt(hourly: OpenMeteoHourly, key: HourlyVariable, index: number): number | null {
  const value = hourly[key]?.[index];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function rounded(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}

function nonNegative(value: number | null): number | null {
  return value === null ? null : Math.max(0, value);
}

/**
 * Open-Meteo の応答から、targets の開催日の記録する時間帯の行を作る。
 * 応答の形が違うときは例外にする（壊れた値を保存しないため）。値が欠けた時間は null で残す。
 */
export function parseOpenMeteoHourly(
  body: unknown,
  targets: readonly MarketWeatherTarget[],
  source: MarketWeatherSource,
): MarketWeatherRow[] {
  const hourly = (body as { hourly?: unknown } | null)?.hourly as OpenMeteoHourly | undefined;
  if (!hourly || !Array.isArray(hourly.time) || !hourly.time.every((t) => Number.isFinite(t))) {
    throw new Error("Unexpected Open-Meteo response");
  }
  const byDate = new Map(targets.map((target) => [target.market_date, target]));
  const hours = new Set(MARKET_WEATHER_HOURS);
  const rows: MarketWeatherRow[] = [];
  hourly.time.forEach((unixSeconds, i) => {
    const { date, hour } = jstDateAndHour(unixSeconds);
    const target = byDate.get(date);
    if (!target || !hours.has(hour)) return;
    const humidity = rounded(numberAt(hourly, "relative_humidity_2m", i));
    const cloud = rounded(numberAt(hourly, "cloud_cover", i));
    const code = rounded(numberAt(hourly, "weather_code", i));
    const direction = rounded(numberAt(hourly, "wind_direction_10m", i));
    rows.push({
      market_id: target.market_id,
      market_date: target.market_date,
      observed_at: new Date(unixSeconds * 1000).toISOString(),
      latitude: target.latitude,
      longitude: target.longitude,
      temperature_c: numberAt(hourly, "temperature_2m", i),
      relative_humidity_pct: humidity === null ? null : Math.min(100, Math.max(0, humidity)),
      precipitation_mm: nonNegative(numberAt(hourly, "precipitation", i)),
      cloud_cover_pct: cloud === null ? null : Math.min(100, Math.max(0, cloud)),
      weather_code: code !== null && code >= 0 && code <= 99 ? code : null,
      wind_speed_ms: nonNegative(numberAt(hourly, "wind_speed_10m", i)),
      wind_direction_deg: direction !== null && direction >= 0 && direction <= 360 ? direction : null,
      wind_gust_ms: nonNegative(numberAt(hourly, "wind_gusts_10m", i)),
      shortwave_radiation_wm2: nonNegative(numberAt(hourly, "shortwave_radiation", i)),
      source,
    });
  });
  return rows;
}
