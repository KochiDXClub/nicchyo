"use client";

import { useCallback, useRef, useState } from "react";
import { isPresenceWindow, type PresenceArea } from "@/lib/analytics/chomePresenceWindow";
import { isAnalyticsOptedOut } from "@/lib/analytics/consentClient";
import { chomeNumberOf } from "@/lib/map/chomeLabel";
import { toIsoDate } from "@/lib/market/calendar";
import type { Shop } from "../types/shopData";
import { distanceMeters } from "../utils/mapRouteGeometry";

/**
 * 丁目ごとの混み具合の件数を送る（#1069 PR-8）。
 * 守るルールは docs/privacy/location-analytics-self-assessment.md の 9 章。
 * 緯度・経度・誤差は端末の中で丁目を求めるのにだけ使い、送るのは丁目の区分だけ。
 */

const SLOT_MS = 10 * 60 * 1000;
/** 誤差がこれより大きい測位では、丁目（長さ 200m ほど）を決められない */
const MAX_ACCURACY_METERS = 100;
/** いちばん近い区画がこれより遠ければ、その丁目にいるとは言えない */
const MAX_STALL_DISTANCE_METERS = 100;
const NOTICE_CLOSED_KEY = "nicchyo:chome-presence-notice-closed";
const SENT_SLOT_KEY = "nicchyo:chome-presence-slot";

/** accuracyMeters は実際に測位できたときだけ入る（失敗時に届く仮の位置には無い） */
export type PresenceFix = { lat: number; lng: number; inMarket: boolean; accuracyMeters?: number };
type Stall = Pick<Shop, "lat" | "lng" | "chome">;

export function presenceAreaOf(fix: PresenceFix & { accuracyMeters: number }, stalls: readonly Stall[]): PresenceArea {
  if (fix.accuracyMeters > MAX_ACCURACY_METERS) return "unknown";
  if (!fix.inMarket) return "outside";
  let nearest: Stall | null = null;
  let nearestDistance = MAX_STALL_DISTANCE_METERS;
  for (const stall of stalls) {
    const distance = distanceMeters(fix, stall);
    if (distance <= nearestDistance) {
      nearest = stall;
      nearestDistance = distance;
    }
  }
  const chome = nearest?.chome ? chomeNumberOf(nearest.chome) : null;
  return chome !== null && chome >= 1 && chome <= 7 ? (String(chome) as PresenceArea) : "unknown";
}

function readNoticeClosed(): boolean {
  try {
    return window.localStorage.getItem(NOTICE_CLOSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** この 10 分にまだ送っていなければ印を付けて true。印を残せない環境では送りすぎるので送らない */
function markSlot(now: number): boolean {
  try {
    const slot = String(Math.floor(now / SLOT_MS));
    if (window.sessionStorage.getItem(SENT_SLOT_KEY) === slot) return false;
    window.sessionStorage.setItem(SENT_SLOT_KEY, slot);
    return true;
  } catch {
    return false;
  }
}

function send(area: PresenceArea): void {
  void fetch("/api/analytics/count", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "chome", area }),
    // 閲覧の識別子（Cookie）を付けない
    credentials: "omit",
    keepalive: true,
  }).catch(() => {});
}

/**
 * onFix に測位のたびの位置を渡す。集計が対象になる端末には一度だけ案内を出し（noticeVisible）、
 * 閉じられるまでは何も送らない。
 */
export function useChomePresenceCount({
  enabled,
  openDateIso,
  stalls,
}: {
  /** 取得設定が ON で、日曜市の地図を見ているか */
  enabled: boolean;
  /** 日曜市が開かれる日（YYYY-MM-DD）。中止・休市・不明なら undefined */
  openDateIso: string | undefined;
  stalls: readonly Stall[];
}) {
  const [noticeVisible, setNoticeVisible] = useState(false);
  const noticeClosedRef = useRef(false);
  const latest = useRef({ enabled, openDateIso, stalls });
  latest.current = { enabled, openDateIso, stalls };

  const onFix = useCallback((fix: PresenceFix) => {
    const { accuracyMeters } = fix;
    const { enabled, openDateIso, stalls } = latest.current;
    if (!enabled || accuracyMeters === undefined) return;
    const now = new Date();
    if (!isPresenceWindow(now) || openDateIso !== toIsoDate(now) || isAnalyticsOptedOut()) return;
    if (!noticeClosedRef.current && !readNoticeClosed()) {
      setNoticeVisible(true);
      return;
    }
    if (markSlot(now.getTime())) send(presenceAreaOf({ ...fix, accuracyMeters }, stalls));
  }, []);

  const closeNotice = useCallback(() => {
    noticeClosedRef.current = true;
    setNoticeVisible(false);
    try {
      window.localStorage.setItem(NOTICE_CLOSED_KEY, "1");
    } catch {
      // 保存できなくても、この画面を開いている間は閉じたままにする
    }
  }, []);

  return { noticeVisible, closeNotice, onFix };
}
