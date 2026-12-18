"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/LocaleContext";
import type { MapCamera } from "../types/mapCamera";
import styles from "./MapGestureHint.module.css";

export const MAP_GESTURE_HINT_SEEN = "nicchyo-map-gesture-hint-seen";
const SHOW_DELAY_MS = 350; // 先に初回案内などの表示を確定させる
const HINT_DURATION_MS = 9000;

function hasSeenHint() {
  try {
    return localStorage.getItem(MAP_GESTURE_HINT_SEEN) === "1";
  } catch {
    return false;
  }
}

function rememberHint() {
  try {
    localStorage.setItem(MAP_GESTURE_HINT_SEEN, "1");
  } catch {
    // 保存できなくても同じマウント内では繰り返さない。
  }
}

type Props = {
  enabled: boolean;
  map: MapCamera | null;
};

export default function MapGestureHint({ enabled, map }: Props) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const offered = useRef(false);

  useEffect(() => {
    if (!enabled || !map || offered.current || hasSeenHint()) return;

    let hideTimer: number | undefined;
    const hide = () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
      setVisible(false);
    };
    const dismissForInput = () => {
      offered.current = true;
      rememberHint();
      hide();
    };
    const onUserZoom = (event?: { originalEvent?: unknown }) => {
      // 自動の画角変更では消さない。キーボードなどの入力はここで拾う。
      if (event?.originalEvent) dismissForInput();
    };
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY !== 0) dismissForInput();
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length >= 2) dismissForInput();
    };
    const container = map.getContainer();

    const showTimer = window.setTimeout(() => {
      offered.current = true;
      rememberHint();
      setVisible(true);
      hideTimer = window.setTimeout(hide, HINT_DURATION_MS);
    }, SHOW_DELAY_MS);

    // 既存のズームとイベントを共有する。zoomstart に入力情報が無い場合も拾い、
    // 倍率が上限・下限でも、地図を試した人には案内を残さない。
    container.addEventListener("wheel", onWheel, { capture: true, passive: true });
    container.addEventListener("touchmove", onTouchMove, { capture: true, passive: true });
    map.on("zoomstart", onUserZoom);
    return () => {
      container.removeEventListener("wheel", onWheel, true);
      container.removeEventListener("touchmove", onTouchMove, true);
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
      map.off("zoomstart", onUserZoom);
    };
  }, [enabled, map]);

  // 別のパネルで中断した案内を、閉じた後に再表示しない。
  useEffect(() => {
    if (!enabled || !map) setVisible(false);
  }, [enabled, map]);

  return (
    <div
      role="status"
      aria-atomic="true"
      className="pointer-events-none absolute inset-0 z-[999] grid place-items-center"
    >
      {enabled && map && visible && (
        <>
          <span className="sr-only [@media(pointer:fine)]:hidden">{t("2本指で地図を拡大・縮小")}</span>
          <span className="sr-only hidden [@media(pointer:fine)]:block">{t("ホイールで地図を拡大・縮小")}</span>
          <svg data-map-gesture="pinch" className="size-28 text-info-fg [@media(pointer:fine)]:hidden" viewBox="0 0 112 112" fill="none" aria-hidden="true">
            {/* 白い縁は地図の色に左右されず、青い指の位置と方向を読み取るため。 */}
            <path d="M24 88l19-19m-19 7v12h12m52-64L69 43m7-19h12v12" stroke="white" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M24 88l19-19m-19 7v12h12m52-64L69 43m7-19h12v12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <g className={styles.fingerStart} data-gesture-motion>
              <circle cx="44" cy="68" r="12" fill="currentColor" fillOpacity=".18" />
              <circle cx="44" cy="68" r="6.5" fill="currentColor" stroke="white" strokeWidth="2.5" />
            </g>
            <g className={styles.fingerEnd} data-gesture-motion>
              <circle cx="68" cy="44" r="12" fill="currentColor" fillOpacity=".18" />
              <circle cx="68" cy="44" r="6.5" fill="currentColor" stroke="white" strokeWidth="2.5" />
            </g>
          </svg>
          <svg data-map-gesture="wheel" className="hidden size-20 text-info-fg [@media(pointer:fine)]:block" viewBox="0 0 80 80" fill="none" aria-hidden="true">
            <rect x="28" y="20" width="25" height="40" rx="12.5" fill="white" fillOpacity=".94" stroke="currentColor" strokeWidth="2.5" />
            <path d="M9 33v14m-4-10 4-4 4 4m-8 6 4 4 4-4m58-10v14m-4-10 4-4 4 4m-8 6 4 4 4-4" stroke="white" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M9 33v14m-4-10 4-4 4 4m-8 6 4 4 4-4m58-10v14m-4-10 4-4 4 4m-8 6 4 4 4-4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path className={styles.wheel} d="M40.5 29v7" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </>
      )}
    </div>
  );
}
