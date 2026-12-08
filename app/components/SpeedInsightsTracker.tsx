"use client";

import { SpeedInsights } from "@vercel/speed-insights/next";
import { isAnalyticsOptedOut } from "@/lib/analytics/consentClient";
import { isSecretTokenPath, toTrackedPath } from "@/lib/analytics/secretPaths";

/**
 * Vercel Speed Insights の送信口。
 * 他の計測（ページ訪問・GA）と同じく、停止設定の端末では送らず、
 * トークンを含むパスと自由入力の検索語（?q=）は URL から外してから送る。
 */
export default function SpeedInsightsTracker() {
  return (
    <SpeedInsights
      beforeSend={(event) => {
        if (isAnalyticsOptedOut()) return null;
        let url: URL;
        try {
          url = new URL(event.url);
        } catch {
          return null;
        }
        if (isSecretTokenPath(url.pathname)) return null;
        return {
          ...event,
          url: `${url.origin}${toTrackedPath(`${url.pathname}${url.search}`)}`,
        };
      }}
    />
  );
}
