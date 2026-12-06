"use client";

import { useSearchParams } from "next/navigation";
import { useAppPathname } from "@/lib/i18n/useAppPathname";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { useEffect, useRef } from "react";

import { startLocaleUsage } from "@/lib/analytics/localeUsage";
import { isSecretTokenPath, toTrackedPath } from "@/lib/analytics/secretPaths";
import {
  ANALYTICS_OPT_OUT_CHANGE_EVENT,
  isAnalyticsOptedOut,
  loadGA,
  trackedPageLocation,
} from "@/lib/analytics/consentClient";

function sendVisit(path: string, durationSeconds: number) {
  if (isAnalyticsOptedOut() || isSecretTokenPath(path)) return;
  const payload = JSON.stringify({ path, durationSeconds });

  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const blob = new Blob([payload], { type: "application/json" });
    navigator.sendBeacon("/api/analytics/page-visit", blob);
    return;
  }

  void fetch("/api/analytics/page-visit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    keepalive: true,
  }).catch(() => undefined);
}

export default function PageVisitTracker() {
  const pathname = useAppPathname();
  const searchParams = useSearchParams();
  const locale = useLocale();
  const pathRef = useRef("");
  const startTimeRef = useRef<number>(Date.now());
  const sentRef = useRef(false);

  const flush = (markComplete: boolean) => {
    if (!pathRef.current || (markComplete && sentRef.current)) return;
    // 1ページ表示につき1回だけ送る（離脱・画面遷移のとき）。0秒でも1として送り、すぐ離れた来訪も数える
    const durationSeconds = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
    sendVisit(pathRef.current, durationSeconds);
    startTimeRef.current = Date.now();
    if (markComplete) {
      sentRef.current = true;
    }
  };

  // 以前は同意バナーが GA を読み込んでいた。バナーを廃止したのでここで読み込む。
  // 停止・再開はその場で効かせたいので、切り替えを購読して読み直す
  // （loadGA が ga-disable も揃えるため、止めているときは読み込まず指示だけ出す）
  useEffect(() => {
    const sync = () => {
      if (process.env.NODE_ENV === "production") loadGA();
    };
    sync();
    window.addEventListener(ANALYTICS_OPT_OUT_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ANALYTICS_OPT_OUT_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    const search = searchParams?.toString();
    // 自由入力のクエリ（?q=）は解析にも GA にも載せない
    const nextPath = toTrackedPath(search ? `${pathname}?${search}` : pathname);

    if (pathRef.current) {
      flush(false);
    }

    pathRef.current = nextPath;
    startTimeRef.current = Date.now();
    sentRef.current = false;

    // 画面遷移ぶんの GA4 page_view。止めている端末では送らない
    if (isAnalyticsOptedOut() || isSecretTokenPath(nextPath)) return;
    try {
      const w = window as Window & { gtag?: (...args: unknown[]) => void };
      if (typeof w?.gtag === "function") {
        w.gtag("event", "page_view", { page_path: nextPath, page_location: trackedPageLocation() });
      }
    } catch {
      // ignore in non-browser environments
    }
  }, [pathname, searchParams]);

  // 言語の使われ方（開いて 3 分後の言語）を 1 訪問に 1 回数える。言語の切り替えはページの読み込み直し
  useEffect(() => startLocaleUsage(locale), [locale]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flush(true);
      } else {
        // 表示に戻ったら、そこから数え直す。隠れていた時間は滞在に含めず、
        // 次の離脱で送れるように送信済みの印も戻す
        startTimeRef.current = Date.now();
        sentRef.current = false;
      }
    };
    const handlePageHide = () => {
      flush(true);
    };

    // 以前は15秒ごとにも送っていた（ページ内の定期送信）。1タブにつき毎分4回の関数呼び出しと
    // web_page_analytics への行追加になり、Active CPU の大半を占めていたため止めた。
    // 滞在時間は画面遷移・非表示・離脱のときにまとめて送る。
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      flush(true);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return null;
}
