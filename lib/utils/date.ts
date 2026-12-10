import { nextSundayJstString } from "@/lib/time/jstDate";

// 日曜市は日本時間の日曜。端末のタイムゾーン（海外からの来訪者・時刻設定のずれた端末）によらず、
// 「次の日曜」や期限は日本時間で決める。

/**
 * 投稿の有効期限として使う「今週の日曜 23:59:59.999（日本時間）」を返す。
 * 日本時間で日曜日に呼ばれた場合は、その日の 23:59:59.999（今夜）を返す。
 */
export function getNextSundayExpiry(now: Date = new Date()): Date {
  return new Date(`${nextSundayJstString(now)}T23:59:59.999+09:00`);
}

/**
 * 次の日曜日（日本時間）の表示用ラベル（例: 7/6（日））を返す。
 * 日本時間で日曜日に呼ばれた場合は当日の日付を返す。
 */
export function getNextSundayLabel(now: Date = new Date()): string {
  const [, month, day] = nextSundayJstString(now).split("-").map(Number);
  return `${month}/${day}（日）`;
}

const jstDate = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "long", day: "numeric" });

/** 「2026年10月3日」の形（日本時間）。端末のタイムゾーンによらず、日本の日付で出す。不正な値は "" */
export function formatJaDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return jstDate.format(date);
}

/** 「10月3日 14:05」の形（日本時間）。操作ログや招待リンクの期限など、いつ起きたかを短く出すとき用 */
export function formatJaDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  // toLocaleString は環境によって「10/3 14:05」のように形が変わるので、部品を取り出して自分で組み立てる。
  // 時刻は日本時間で出す（端末のタイムゾーンによらない）
  const parts = Object.fromEntries(jstDateTimeParts.formatToParts(date).map((part) => [part.type, part.value]));
  return `${Number(parts.month)}月${Number(parts.day)}日 ${parts.hour}:${parts.minute}`;
}

const jstDateTimeParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const jstYmd = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" });
const jstYmdHm = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** 「2026/12/10」の形（日本時間）。サーバー（UTC）で整形しても日本の日付になる。空・不正な値は fallback */
export function formatJstYmd(value: string | null | undefined, fallback = "-"): string {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return jstYmd.format(date);
}

/** 「2026/12/10 14:05」の形（日本時間）。空・不正な値は fallback */
export function formatJstYmdHm(value: string | null | undefined, fallback = "-"): string {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return jstYmdHm.format(date);
}
