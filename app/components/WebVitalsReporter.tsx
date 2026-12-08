"use client";

import { useEffect } from "react";
import { isAnalyticsOptedOut } from "@/lib/analytics/consentClient";
import { isSecretTokenPath } from "@/lib/analytics/secretPaths";
import type { WebVitalMetric, WebVitalValues } from "@/lib/observability/webVitals";

type LayoutShiftEntry = PerformanceEntry & { value: number; hadRecentInput: boolean };
type EventTimingEntry = PerformanceEntry & { duration: number; interactionId?: number };

/**
 * 表示速度（LCP・INP・FCP・TTFB・CLS）を 1 ページ表示につき 1 回まとめて送る。
 * 送るのは /api/analytics/web-vitals。画面には何も出さない。計測の拒否（opt-out）をした端末では送らない。
 *
 * - LCP: 最後の描画。最初の操作（クリック・キー入力）以降は更新しない
 * - CLS: 最大のまとまり（5 秒以内・1 秒以内の間隔で続くずれ）の合計
 * - INP: 操作の遅さの最大値で近似する（正式な p98 の計算はしない）
 * - 送信は、ページが隠れた（タブ切替・離脱）ときに 1 回だけ
 */
export default function WebVitalsReporter() {
  useEffect(() => {
    // トークン入りのページ（/claim・/join）は計測しない
    // トークン入りのページ（/claim・/join）は計測しない
    if (typeof PerformanceObserver === "undefined" || isSecretTokenPath(window.location.pathname)) return;

    // 計測するのは最初に開いたページ（layout に置くので、アプリ内の移動では作り直されない）
    const landingPath = window.location.pathname;
    const values: WebVitalValues = {};
    const observers: PerformanceObserver[] = [];
    let inputSeen = false;
    let sent = false;
    let sessionValue = 0;
    let sessionStart = 0;
    let lastShift = 0;

    const observe = (type: string, options: Record<string, unknown>, onEntries: (entries: PerformanceEntry[]) => void) => {
      try {
        const observer = new PerformanceObserver((list) => onEntries(list.getEntries()));
        observer.observe({ type, buffered: true, ...options } as PerformanceObserverInit);
        observers.push(observer);
      } catch {
        // 対応していない指標の種類は読み飛ばす
      }
    };

    observe("largest-contentful-paint", {}, (entries) => {
      if (inputSeen) return;
      const last = entries[entries.length - 1];
      if (last) values.LCP = last.startTime;
    });

    observe("layout-shift", {}, (entries) => {
      for (const entry of entries as LayoutShiftEntry[]) {
        if (entry.hadRecentInput) continue;
        const continuesSession = sessionValue > 0 && entry.startTime - lastShift < 1000 && entry.startTime - sessionStart < 5000;
        if (continuesSession) {
          sessionValue += entry.value;
        } else {
          sessionValue = entry.value;
          sessionStart = entry.startTime;
        }
        lastShift = entry.startTime;
        values.CLS = Math.max(values.CLS ?? 0, sessionValue);
      }
    });

    observe("event", { durationThreshold: 40 }, (entries) => {
      for (const entry of entries as EventTimingEntry[]) {
        if (!entry.interactionId) continue;
        values.INP = Math.max(values.INP ?? 0, entry.duration);
      }
    });

    observe("paint", {}, (entries) => {
      const fcp = entries.find((entry) => entry.name === "first-contentful-paint");
      if (fcp) values.FCP = fcp.startTime;
    });

    const navigation = typeof performance !== "undefined" ? performance.getEntriesByType("navigation")[0] : undefined;
    if (navigation && "responseStart" in navigation) {
      values.TTFB = (navigation as PerformanceNavigationTiming).responseStart;
    }

    const markInput = () => {
      inputSeen = true;
    };
    const flush = () => {
      if (sent) return;
      sent = true;
      const metrics = Object.keys(values) as WebVitalMetric[];
      if (metrics.length === 0 || isAnalyticsOptedOut()) return;
      const payload = JSON.stringify({ path: landingPath, values });
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon("/api/analytics/web-vitals", new Blob([payload], { type: "application/json" }));
        return;
      }
      void fetch("/api/analytics/web-vitals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };

    window.addEventListener("pointerdown", markInput, { once: true, capture: true });
    window.addEventListener("keydown", markInput, { once: true, capture: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);

    return () => {
      observers.forEach((observer) => observer.disconnect());
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("pointerdown", markInput, { capture: true });
      window.removeEventListener("keydown", markInput, { capture: true });
    };
  }, []);

  return null;
}
