"use client";

import { useEffect } from "react";
import { isAnalyticsOptedOut } from "@/lib/analytics/consentClient";

// 同じ画面を開いている間に送る数の上限と、同じ内容の重複の抑制（暴走したエラーで API を埋めない）
const MAX_REPORTS_PER_PAGE_LOAD = 5;
const MAX_BREADCRUMBS = 10;

type Breadcrumb = { type: "click" | "nav"; target: string | null; path: string };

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

/** 押した部品の説明。「何を押したか」だけで、入力欄の中身や本文のテキストは含めない */
function describeTarget(element: Element | null): string | null {
  const el = element?.closest("button, a, [role], input, select, textarea, summary, label");
  if (!el) return null;
  const tag = el.tagName.toLowerCase();
  const parts = [tag];
  const role = el.getAttribute("role");
  if (role) parts.push(`role=${role}`);
  const label = el.getAttribute("aria-label");
  if (label) parts.push(`aria-label=${label.slice(0, 40)}`);
  const id = el.getAttribute("id");
  if (id) parts.push(`id=${id.slice(0, 40)}`);
  if (tag === "input") parts.push(`type=${(el.getAttribute("type") ?? "text").slice(0, 12)}`);
  if (tag === "a") {
    // リンク先はパスだけ（クエリ・ハッシュ・外部ドメインは持たない）
    const href = el.getAttribute("href");
    if (href?.startsWith("/")) parts.push(`href=${href.split(/[?#]/)[0].slice(0, 80)}`);
  }
  return parts.join(" ");
}

function browserFamily(): string | null {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/CriOS|Chrome\//.test(ua)) return "Chrome";
  if (/FxiOS|Firefox\//.test(ua)) return "Firefox";
  if (/Safari\//.test(ua)) return "Safari";
  return null;
}

function environment() {
  const width = window.innerWidth;
  return {
    browser: browserFamily(),
    viewport: width < 640 ? "sm" : width < 1024 ? "md" : "lg",
    locale: document.documentElement.lang || null,
  };
}

/**
 * ブラウザで起きた JS エラー（window error / unhandledrejection）を /api/client-errors へ送る。
 * 画面には何も出さない。計測の拒否（opt-out）をしている来訪者には送らない。
 * 送る内容: メッセージ・スタック先頭・ファイル名と行列・ページのパス（クエリなし）・
 * 直前の操作（押した部品の説明とページ移動）・ブラウザの種類／画面幅の区分／言語。
 * 入力欄の中身、本文テキスト、端末を見分ける ID は送らない（サーバーでもメール・長い数字を伏せる）。
 */
export default function ClientErrorReporter() {
  useEffect(() => {
    let sent = 0;
    const seen = new Set<string>();
    const breadcrumbs: Breadcrumb[] = [];
    let lastPath = window.location.pathname;

    const addBreadcrumb = (crumb: Breadcrumb) => {
      breadcrumbs.push(crumb);
      if (breadcrumbs.length > MAX_BREADCRUMBS) breadcrumbs.shift();
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? describeTarget(event.target) : null;
      addBreadcrumb({ type: "click", target, path: window.location.pathname });
      // クリックで画面遷移したときにページ移動も残す（pathname の変化を次のイベントで拾う）
      queueMicrotask(() => {
        if (window.location.pathname !== lastPath) {
          lastPath = window.location.pathname;
          addBreadcrumb({ type: "nav", target: null, path: lastPath });
        }
      });
    };

    const report = (
      kind: "error" | "unhandledrejection",
      message: string,
      extra: Record<string, unknown> = {}
    ) => {
      if (sent >= MAX_REPORTS_PER_PAGE_LOAD || isAnalyticsOptedOut()) return;
      const key = `${kind}:${message}:${extra.source ?? ""}:${extra.line ?? ""}`;
      if (seen.has(key)) return;
      seen.add(key);
      sent += 1;
      send({
        kind,
        message,
        path: window.location.pathname,
        breadcrumbs: [...breadcrumbs],
        env: environment(),
        ...extra,
      });
    };

    const onError = (event: ErrorEvent) => {
      // 別オリジンのスクリプトの "Script error." は手がかりが無いので送らない
      if (!event.message || event.message === "Script error.") return;
      report("error", event.message, {
        source: event.filename || null,
        line: event.lineno || null,
        column: event.colno || null,
        stack: event.error instanceof Error ? event.error.stack ?? null : null,
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      report("unhandledrejection", reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason), {
        stack: reason instanceof Error ? reason.stack ?? null : null,
      });
    };

    document.addEventListener("click", onClick, { capture: true, passive: true });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
