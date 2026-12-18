"use client";

import { useEffect, useRef, useState } from "react";
import { Mouse } from "lucide-react";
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
    const onUserZoom = (event?: { originalEvent?: unknown }) => {
      // 店舗表示など、アプリ側の画角変更では消さない。
      if (!event?.originalEvent) return;
      offered.current = true;
      rememberHint();
      hide();
    };

    const showTimer = window.setTimeout(() => {
      offered.current = true;
      rememberHint();
      setVisible(true);
      hideTimer = window.setTimeout(hide, HINT_DURATION_MS);
    }, SHOW_DELAY_MS);

    map.on("zoomstart", onUserZoom);
    return () => {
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
      className="pointer-events-none absolute inset-x-3 top-40 z-[999] flex justify-center lg:top-4"
    >
      {enabled && map && visible && (
        <div className="flex max-w-full items-center gap-2 rounded-chip border border-line bg-white px-3 py-2 text-sm font-medium text-nicchyo-ink shadow-card">
          <svg className="size-5 shrink-0 [@media(pointer:fine)]:hidden" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <g className={styles.pinch}>
              <path d="M9 6H4v5m0-5 6 6m5 6h5v-5m0 5-6-6" />
            </g>
          </svg>
          <Mouse aria-hidden="true" className="hidden size-5 shrink-0 [@media(pointer:fine)]:block" />
          <span className="[@media(pointer:fine)]:hidden">{t("2本指で地図を拡大・縮小")}</span>
          <span className="hidden [@media(pointer:fine)]:inline">{t("ホイールで地図を拡大・縮小")}</span>
        </div>
      )}
    </div>
  );
}
