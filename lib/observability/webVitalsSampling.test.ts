import { describe, expect, it } from "vitest";
import {
  clampSampleRate,
  DEFAULT_WEB_VITALS_SAMPLE_RATE,
  isVisitorSampled,
  rateFromPercent,
  visitorSampleValue,
} from "./webVitalsSampling";

const IDS = Array.from({ length: 4000 }, (_, i) => `visitor-${i.toString(36).padStart(8, "0")}-abcdef`);

describe("visitorSampleValue", () => {
  it("同じ来訪者 ID には毎回同じ値を返し、0 以上 1 未満に収める", () => {
    const id = "3f2c9a10-7d1e-4b8a-9c55-0123456789ab";
    expect(visitorSampleValue(id)).toBe(visitorSampleValue(id));
    for (const value of IDS.map(visitorSampleValue)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("来訪者の割合がおよそ設定どおりになる（10% なら 10% 前後）", () => {
    const sampled = IDS.filter((id) => isVisitorSampled(id, 0.1)).length;
    const ratio = sampled / IDS.length;
    expect(ratio).toBeGreaterThan(0.07);
    expect(ratio).toBeLessThan(0.13);
  });
});

describe("isVisitorSampled", () => {
  it("割合 0 なら誰も対象にしない", () => {
    expect(IDS.some((id) => isVisitorSampled(id, 0))).toBe(false);
  });

  it("割合 1 なら全員が対象", () => {
    expect(IDS.every((id) => isVisitorSampled(id, 1))).toBe(true);
  });

  it("割合を上げると、下げたときの対象は全部含まれる（同じ人の判定が割合で単調に変わる）", () => {
    const low = IDS.filter((id) => isVisitorSampled(id, 0.05));
    const high = IDS.filter((id) => isVisitorSampled(id, 0.2));
    expect(low.every((id) => high.includes(id))).toBe(true);
  });
});

describe("clampSampleRate / rateFromPercent", () => {
  it("未設定や不正な値は既定値（10%）", () => {
    expect(clampSampleRate(undefined)).toBe(DEFAULT_WEB_VITALS_SAMPLE_RATE);
    expect(clampSampleRate("0.5")).toBe(DEFAULT_WEB_VITALS_SAMPLE_RATE);
    expect(DEFAULT_WEB_VITALS_SAMPLE_RATE).toBe(0.1);
  });

  it("保存値は 0〜1 に丸める", () => {
    expect(clampSampleRate(-1)).toBe(0);
    expect(clampSampleRate(3)).toBe(1);
  });

  it("管理画面のパーセントを割合にする。範囲外と不正は null", () => {
    expect(rateFromPercent(10)).toBe(0.1);
    expect(rateFromPercent(0)).toBe(0);
    expect(rateFromPercent(100)).toBe(1);
    expect(rateFromPercent(101)).toBeNull();
    expect(rateFromPercent(-1)).toBeNull();
    expect(rateFromPercent("10")).toBeNull();
  });
});
