"use client";

import { useEffect } from "react";
import { isAnalyticsOptedOut } from "@/lib/analytics/consentClient";

// 同じ画面を開いている間に送る数の上限と、同じ内容の重複の抑制（暴走したエラーで API を埋めない）
const MAX_REPORTS_PER_PAGE_LOAD = 5;

function send(report: Record<string, unknown>) {
  const payload = JSON.stringify(report);
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    navigator.sendBeacon("/api/client-errors", new Blob([payload], { type: "application/json" }));
    return;
  }
  void fetch("/api/client-errors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    keepalive: true,
  }).catch(() => undefined);
}

/**
 * ブラウザで起きた JS エラー（window error / unhandledrejection）を /api/client-errors へ送る。
 * 画面には何も出さない。計測の拒否（opt-out）をしている来訪者には送らない。
 * スタックは送らず、メッセージ・ファイル名・行列・パス（クエリなし）だけ。
 */
export default function ClientErrorReporter() {
  useEffect(() => {
    let sent = 0;
    const seen = new Set<string>();

    const report = (kind: "error" | "unhandledrejection", message: string, extra: Record<string, unknown> = {}) => {
      if (sent >= MAX_REPORTS_PER_PAGE_LOAD || isAnalyticsOptedOut()) return;
      const key = `${kind}:${message}:${extra.source ?? ""}:${extra.line ?? ""}`;
      if (seen.has(key)) return;
      seen.add(key);
      sent += 1;
      send({ kind, message, path: window.location.pathname, ...extra });
    };

    const onError = (event: ErrorEvent) => {
      // 別オリジンのスクリプトの "Script error." は手がかりが無いので送らない
      if (!event.message || event.message === "Script error.") return;
      report("error", event.message, {
        source: event.filename || null,
        line: event.lineno || null,
        column: event.colno || null,
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      report("unhandledrejection", reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason));
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
