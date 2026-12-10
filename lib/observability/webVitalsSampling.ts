/**
 * 表示速度（Web Vitals）の計測の抽出（サンプリング）。
 *
 * 来訪者単位で決める。匿名の来訪者 ID（cookie nicchyo_visitor_id）をハッシュして 0〜1 の値にし、
 * 設定の割合より小さい人だけが計測・送信の対象になる。同じ人は何回来ても同じ判定になる。
 * 割合（rate）は保存する行にも入れ、管理画面で件数を割って推定値を出すのに使う。
 */

export const WEB_VITALS_VISITOR_COOKIE = "nicchyo_visitor_id";

export const WEB_VITALS_SAMPLING_SETTINGS_KEY = "web_vitals_sampling";

export const DEFAULT_WEB_VITALS_SAMPLE_RATE = 0.1;

export function isValidVisitorKey(value: string): boolean {
  return value.length >= 16 && value.length <= 128;
}

/** 来訪者 ID を 0 以上 1 未満の値にする（FNV-1a + 仕上げの混ぜ。同じ ID には同じ値） */
export function visitorSampleValue(visitorKey: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < visitorKey.length; i += 1) {
    hash ^= visitorKey.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0x100000000;
}

/** 割合 rate のとき、この来訪者が対象か。rate が 0 以下なら対象外 */
export function isVisitorSampled(visitorKey: string, rate: number): boolean {
  if (!(rate > 0)) return false;
  return visitorSampleValue(visitorKey) < rate;
}

/** 保存値を 0〜1 に丸める。数値でなければ既定値 */
export function clampSampleRate(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_WEB_VITALS_SAMPLE_RATE;
  return Math.min(1, Math.max(0, value));
}

/** 管理画面からの入力（パーセント 0〜100）を割合にする。範囲外・不正は null */
export function rateFromPercent(percent: unknown): number | null {
  if (typeof percent !== "number" || !Number.isFinite(percent)) return null;
  if (percent < 0 || percent > 100) return null;
  return Math.round(percent) / 100;
}
