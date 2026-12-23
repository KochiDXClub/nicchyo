import { describe, expect, it, vi } from "vitest";
import {
  MARKET_WEATHER_HOURS,
  buildOpenMeteoUrl,
  chooseWeatherSource,
  isDateString,
  parseOpenMeteoHourly,
  splitRangeBySource,
  type MarketWeatherTarget,
} from "./weather";
import { syncMarketWeather } from "./weather.server";

const target: MarketWeatherTarget = { market_id: "m-1", market_date: "2026-12-20", latitude: 33.5609, longitude: 133.5379 };

/** JST のその日の0時〜23時の unixtime を並べた、Open-Meteo の形の応答を作る */
function dayResponse(date: string, values: Partial<Record<string, (number | null)[]>> = {}) {
  const start = Date.parse(`${date}T00:00:00+09:00`) / 1000;
  const time = Array.from({ length: 24 }, (_, h) => start + h * 3600);
  const fill = (v: number) => Array.from({ length: 24 }, () => v);
  return {
    hourly: {
      time,
      temperature_2m: fill(12.3),
      relative_humidity_2m: fill(64),
      precipitation: fill(0.4),
      cloud_cover: fill(80),
      weather_code: fill(61),
      wind_speed_10m: fill(3.2),
      wind_direction_10m: fill(270),
      wind_gusts_10m: fill(7.5),
      shortwave_radiation: fill(150),
      ...values,
    },
  };
}

describe("isDateString", () => {
  it.each(["2026-12-20", "2024-02-29"])("正しい日付を受け付ける: %s", (v) => expect(isDateString(v)).toBe(true));
  it.each(["2026-02-30", "2026-13-01", "2026-12-32", "2026-1-01", "20261220", "", null, 20261220])("正しくない日付を弾く: %s", (v) =>
    expect(isDateString(v)).toBe(false));
});

describe("どちらのAPIで取るか", () => {
  it("7日以内は予報API、それより古い日は過去API", () => {
    expect(chooseWeatherSource("2026-12-16", "2026-12-23")).toBe("open-meteo-forecast");
    expect(chooseWeatherSource("2026-12-15", "2026-12-23")).toBe("open-meteo-archive");
  });

  it("期間を種類の変わり目で分ける", () => {
    expect(splitRangeBySource("2026-12-01", "2026-12-22", "2026-12-23")).toEqual([
      { from: "2026-12-01", to: "2026-12-15", source: "open-meteo-archive" },
      { from: "2026-12-16", to: "2026-12-22", source: "open-meteo-forecast" },
    ]);
    expect(splitRangeBySource("2026-12-17", "2026-12-22", "2026-12-23")).toEqual([
      { from: "2026-12-17", to: "2026-12-22", source: "open-meteo-forecast" },
    ]);
    expect(splitRangeBySource("2025-01-05", "2025-12-28", "2026-12-23")).toEqual([
      { from: "2025-01-05", to: "2025-12-28", source: "open-meteo-archive" },
    ]);
  });

  it("分けた結果が chooseWeatherSource と食い違わない", () => {
    for (const part of splitRangeBySource("2026-12-01", "2026-12-22", "2026-12-23")) {
      expect(chooseWeatherSource(part.from, "2026-12-23")).toBe(part.source);
      expect(chooseWeatherSource(part.to, "2026-12-23")).toBe(part.source);
    }
  });
});

describe("buildOpenMeteoUrl", () => {
  it("過去APIと予報APIで宛先を変え、風は m/s・時刻は JST で頼む", () => {
    const archive = new URL(buildOpenMeteoUrl({ source: "open-meteo-archive", latitude: 33.56091234, longitude: 133.5379, from: "2025-01-05", to: "2025-12-28" }));
    expect(archive.origin + archive.pathname).toBe("https://archive-api.open-meteo.com/v1/archive");
    expect(archive.searchParams.get("latitude")).toBe("33.56091");
    expect(archive.searchParams.get("wind_speed_unit")).toBe("ms");
    expect(archive.searchParams.get("timezone")).toBe("Asia/Tokyo");
    expect(archive.searchParams.get("start_date")).toBe("2025-01-05");
    expect(archive.searchParams.get("end_date")).toBe("2025-12-28");
    expect(archive.searchParams.get("hourly")).toContain("cloud_cover");
    const forecast = new URL(buildOpenMeteoUrl({ source: "open-meteo-forecast", latitude: 33.56, longitude: 133.53, from: "2026-12-20", to: "2026-12-20" }));
    expect(forecast.origin + forecast.pathname).toBe("https://api.open-meteo.com/v1/forecast");
  });
});

describe("parseOpenMeteoHourly", () => {
  it("開催日の5時〜18時台（JST）だけを行にする", () => {
    const rows = parseOpenMeteoHourly(dayResponse("2026-12-20"), [target], "open-meteo-forecast");
    expect(rows).toHaveLength(MARKET_WEATHER_HOURS.length);
    expect(rows[0]).toEqual({
      market_id: "m-1",
      market_date: "2026-12-20",
      observed_at: "2026-12-19T20:00:00.000Z",
      latitude: 33.5609,
      longitude: 133.5379,
      temperature_c: 12.3,
      relative_humidity_pct: 64,
      precipitation_mm: 0.4,
      cloud_cover_pct: 80,
      weather_code: 61,
      wind_speed_ms: 3.2,
      wind_direction_deg: 270,
      wind_gust_ms: 7.5,
      shortwave_radiation_wm2: 150,
      source: "open-meteo-forecast",
    });
    expect(rows.at(-1)?.observed_at).toBe("2026-12-20T09:00:00.000Z");
  });

  it("開催日でない日の値は使わない", () => {
    const body = dayResponse("2026-12-19");
    expect(parseOpenMeteoHourly(body, [target], "open-meteo-archive")).toEqual([]);
  });

  it("欠けた値は null にし、範囲外の値は保存できる形に直す", () => {
    const nulls = Array.from({ length: 24 }, () => null);
    const rows = parseOpenMeteoHourly(dayResponse("2026-12-20", {
      temperature_2m: nulls,
      cloud_cover: Array.from({ length: 24 }, () => 100.4),
      precipitation: Array.from({ length: 24 }, () => -0.01),
      weather_code: Array.from({ length: 24 }, () => 120),
    }), [target], "open-meteo-forecast");
    expect(rows[0].temperature_c).toBeNull();
    expect(rows[0].cloud_cover_pct).toBe(100);
    expect(rows[0].precipitation_mm).toBe(0);
    expect(rows[0].weather_code).toBeNull();
  });

  it.each([null, {}, { hourly: {} }, { hourly: { time: ["x"] } }])("形の違う応答は例外にする: %j", (body) => {
    expect(() => parseOpenMeteoHourly(body, [target], "open-meteo-forecast")).toThrow();
  });
});

describe("syncMarketWeather", () => {
  function fakeDb(targets: MarketWeatherTarget[], upsertError: unknown = null) {
    const upsert = vi.fn().mockResolvedValue({ error: upsertError });
    const db = {
      rpc: vi.fn().mockResolvedValue({ data: targets, error: null }),
      from: vi.fn(() => ({ upsert })),
    };
    return { db, upsert };
  }

  it("未保存の開催日を市ごとにまとめて取り、行を保存する", async () => {
    const other = { ...target, market_date: "2026-12-17" };
    const { db, upsert } = fakeDb([other, target]);
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({
      hourly: {
        time: [...dayResponse("2026-12-17").hourly.time, ...dayResponse("2026-12-20").hourly.time],
        cloud_cover: Array.from({ length: 48 }, () => 10),
      },
    }));
    const result = await syncMarketWeather({ db: db as never, from: "2026-12-17", to: "2026-12-22", today: "2026-12-23", fetchImpl });
    expect(db.rpc).toHaveBeenCalledWith("market_weather_targets", { p_from: "2026-12-17", p_to: "2026-12-22" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const url = new URL(fetchImpl.mock.calls[0][0]);
    expect(url.searchParams.get("start_date")).toBe("2026-12-17");
    expect(url.searchParams.get("end_date")).toBe("2026-12-20");
    expect(upsert).toHaveBeenCalledWith(expect.any(Array), { onConflict: "market_id,observed_at" });
    expect(upsert.mock.calls[0][0]).toHaveLength(MARKET_WEATHER_HOURS.length * 2);
    expect(result).toEqual({ targets: 2, saved: 2, failed: 0 });
  });

  it("古い日と新しい日はAPIを分けて取る", async () => {
    const old = { ...target, market_date: "2026-11-29" };
    const { db } = fakeDb([old, target]);
    const fetchImpl = vi.fn(async (url: string) =>
      Response.json(dayResponse(url.includes("archive") ? "2026-11-29" : "2026-12-20")));
    const result = await syncMarketWeather({ db: db as never, from: "2026-11-29", to: "2026-12-22", today: "2026-12-23", fetchImpl: fetchImpl as never });
    expect(fetchImpl.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
      "archive-api.open-meteo.com",
      "api.open-meteo.com",
    ]);
    expect(result).toEqual({ targets: 2, saved: 2, failed: 0 });
  });

  it("取れなかった日は保存せず失敗として数える", async () => {
    const { db, upsert } = fakeDb([target]);
    const fetchImpl = vi.fn().mockResolvedValue(new Response("busy", { status: 429 }));
    const result = await syncMarketWeather({ db: db as never, from: "2026-12-20", to: "2026-12-20", today: "2026-12-23", fetchImpl });
    expect(upsert).not.toHaveBeenCalled();
    expect(result).toEqual({ targets: 1, saved: 0, failed: 1 });
  });

  it("保存に失敗した日は失敗として数える", async () => {
    const { db } = fakeDb([target], { message: "db down" });
    const fetchImpl = vi.fn().mockResolvedValue(Response.json(dayResponse("2026-12-20")));
    const result = await syncMarketWeather({ db: db as never, from: "2026-12-20", to: "2026-12-20", today: "2026-12-23", fetchImpl });
    expect(result).toEqual({ targets: 1, saved: 0, failed: 1 });
  });

  it("未保存の開催日が無ければ何も取りに行かない", async () => {
    const { db } = fakeDb([]);
    const fetchImpl = vi.fn();
    const result = await syncMarketWeather({ db: db as never, from: "2026-12-16", to: "2026-12-22", today: "2026-12-23", fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toEqual({ targets: 0, saved: 0, failed: 0 });
  });
});
