import { isAnalyticsOptedOut } from "@/lib/analytics/consentClient";
import { isLocalizablePath, isLocale, stripLocalePrefix, type Locale } from "@/lib/i18n/config";

/** 開いてから何ミリ秒たった時点の言語を数えるか（#1069 の「最初の 3 分」） */
export const LOCALE_USAGE_DELAY_MS = 3 * 60 * 1000;

const STATE_KEY = "nicchyo:locale-usage";

/** 1 回の訪問（タブ）の状態。言語の切り替えはページを読み込み直すので、sessionStorage に持つ */
type VisitState = { startedAt: number; firstLocale: Locale; switched: boolean; sent: boolean };

function parseState(raw: string | null): VisitState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<VisitState>;
    if (
      typeof value.startedAt === "number" &&
      isLocale(value.firstLocale) &&
      typeof value.switched === "boolean" &&
      typeof value.sent === "boolean"
    ) {
      return value as VisitState;
    }
  } catch {
    // 壊れた値は新しい訪問として扱う
  }
  return null;
}

function readState(): VisitState | null {
  return parseState(window.sessionStorage.getItem(STATE_KEY));
}

function writeState(state: VisitState): void {
  window.sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
}

function send(locale: Locale, switched: boolean): void {
  void fetch("/api/analytics/count", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "locale", locale, switched }),
    keepalive: true,
  }).catch(() => {});
}

/**
 * 言語の使われ方を、1 回の訪問（タブ）につき 1 回だけ数える（#1069 PR-4）。
 * 開いてから 3 分たった時点の言語と、それまでに言語を切り替えたか（switched）だけを送る。
 * 3 分より前に離れた訪問は数えない。端末を見分ける ID は送らない。
 *
 * 言語の切り替えはページの読み込み直しなので、ページごとに呼ばれる。訪問の始まり・最初の言語・
 * 切り替えの有無は sessionStorage に持ち、残りの時間だけタイマーを掛け直す。
 * sessionStorage が使えないと切り替えをまたいで正しく数えられないので、数えない。
 * 戻り値はタイマーを止める関数（ページを離れる・言語が変わるときに呼ぶ）。
 */
export function startLocaleUsage(locale: Locale): () => void {
  const noop = () => {};
  if (typeof window === "undefined") return noop;

  let state: VisitState;
  const now = Date.now();
  try {
    const saved = readState();
    if (!saved) {
      state = { startedAt: now, firstLocale: locale, switched: false, sent: false };
    } else {
      state = saved;
      if (state.sent) return noop;
      if (now - state.startedAt >= LOCALE_USAGE_DELAY_MS) {
        // 3 分より前に離れ、過ぎてから同じタブに戻ってきた。この訪問は数えない
        writeState({ ...state, sent: true });
        return noop;
      }
      if (locale !== state.firstLocale) state = { ...state, switched: true };
    }
    writeState(state);
  } catch {
    return noop;
  }

  const timer = window.setTimeout(() => {
    try {
      const latest = readState();
      if (!latest || latest.sent) return;
      writeState({ ...latest, sent: true });
      // 運営・出店者向けの画面（多言語化の対象外）にいる人は来訪者として数えない
      if (isAnalyticsOptedOut() || !isLocalizablePath(stripLocalePrefix(window.location.pathname).pathname)) return;
      send(locale, latest.switched);
    } catch {
      // 数えられなくても画面の動作には影響させない
    }
  }, state.startedAt + LOCALE_USAGE_DELAY_MS - now);

  return () => window.clearTimeout(timer);
}
