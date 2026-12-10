/**
 * 来訪者のブラウザで起きた JavaScript エラーの報告（クライアント → /api/client-errors）の形と整形。
 *
 * デバッグできるよう、エラー文はできるだけそのまま・スタック・直前の操作（どの部品を押したか）・
 * ページを残す。その代わり、個人情報・トークンを持ち込まないため、サーバー側でも必ずここで作り直す:
 * - パスは「クエリ・ハッシュなし」にし、/claim /join（トークン入り）は載せない
 * - メッセージ・スタック・ファイル名の URL からクエリ・ハッシュを外す。メールアドレスと長い数字は伏せる
 * - 直前の操作は「何を押したか（タグ・role・aria-label・id）」だけ。入力欄の中身・本文テキストは持たない
 * 端末や人を見分ける ID・IP は持たない。
 */

import { createHash } from "node:crypto";
import { isSecretTokenPath } from "@/lib/analytics/secretPaths";

export type ClientErrorKind = "error" | "unhandledrejection";

export type Breadcrumb = {
  /** click: 部品を押した／nav: ページを移った */
  type: "click" | "nav";
  /** click のときは「button[aria-label=閉じる]」のような部品の説明。nav のときは null */
  target: string | null;
  /** そのときのページのパス（クエリなし） */
  path: string | null;
};

export type ClientErrorReport = {
  kind: ClientErrorKind;
  message: string;
  /** エラーが起きたファイル名（basename）。分からなければ null */
  source: string | null;
  line: number | null;
  column: number | null;
  /** 発生したページのパス（クエリなし）。トークン入りのパスは null */
  path: string | null;
  /** スタック（先頭の数行・URL のクエリなし）。無ければ null */
  stack: string | null;
  /** 直前の操作（古い順・最大10件） */
  breadcrumbs: Breadcrumb[];
  /** 環境の粗い区分（ブラウザの種類・画面幅の区分・言語）。端末は特定できない */
  env: { browser: string | null; viewport: "sm" | "md" | "lg" | null; locale: string | null };
};

const MAX_MESSAGE = 500;
const MAX_STACK = 1500;
const MAX_STACK_LINES = 8;
const MAX_BREADCRUMBS = 10;
const MAX_TARGET = 120;

function stripUrlQuery(text: string): string {
  return text.replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, "$1");
}

/** メールアドレスと、電話番号・ID のような 9 桁以上の数字の並びを伏せる */
export function redactPersonalText(text: string): string {
  return text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\d[\d\- ]{7,}\d/g, "[number]");
}

function clean(text: string, max: number): string {
  return redactPersonalText(stripUrlQuery(text)).slice(0, max);
}

function basename(source: string): string {
  const withoutQuery = source.split(/[?#]/)[0] ?? "";
  return (withoutQuery.split("/").pop() ?? "").slice(0, 120);
}

function toInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 1e7 ? value : null;
}

function cleanPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  const cleaned = (value.split(/[?#]/)[0] ?? "").slice(0, 200);
  return isSecretTokenPath(cleaned) ? null : cleaned;
}

function parseBreadcrumbs(value: unknown): Breadcrumb[] {
  if (!Array.isArray(value)) return [];
  const out: Breadcrumb[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (raw.type !== "click" && raw.type !== "nav") continue;
    out.push({
      type: raw.type,
      target: raw.type === "click" && typeof raw.target === "string" ? clean(raw.target, MAX_TARGET) : null,
      path: cleanPath(raw.path),
    });
  }
  return out.slice(-MAX_BREADCRUMBS);
}

function parseEnv(value: unknown): ClientErrorReport["env"] {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const viewport = raw.viewport === "sm" || raw.viewport === "md" || raw.viewport === "lg" ? raw.viewport : null;
  const browser = typeof raw.browser === "string" ? raw.browser.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 30) || null : null;
  const locale = typeof raw.locale === "string" && /^[a-z]{2}(-[A-Za-z]{2})?$/.test(raw.locale) ? raw.locale : null;
  return { browser, viewport, locale };
}

/** 受け取った JSON を検証して作り直す。形が違えば null（呼び出し側は 400） */
export function parseClientError(input: unknown): ClientErrorReport | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (raw.kind !== "error" && raw.kind !== "unhandledrejection") return null;
  if (typeof raw.message !== "string" || raw.message.trim() === "") return null;

  const stack =
    typeof raw.stack === "string" && raw.stack.trim() !== ""
      ? clean(raw.stack.split("\n").slice(0, MAX_STACK_LINES).join("\n"), MAX_STACK)
      : null;

  return {
    kind: raw.kind,
    message: clean(raw.message, MAX_MESSAGE),
    source: typeof raw.source === "string" && raw.source ? basename(raw.source) : null,
    line: toInt(raw.line),
    column: toInt(raw.column),
    path: cleanPath(raw.path),
    stack,
    breadcrumbs: parseBreadcrumbs(raw.breadcrumbs),
    env: parseEnv(raw.env),
  };
}

/**
 * 「同じエラー」の見分け。数字を # にそろえ（「Item 12」と「Item 7」を同じに）、
 * 種類・メッセージ・ファイル・行列で 16 文字のハッシュにする。ページや操作は含めない。
 */
export function clientErrorFingerprint(report: ClientErrorReport): string {
  const normalized = report.message.replace(/\d+/g, "#");
  return createHash("sha256")
    .update([report.kind, normalized, report.source ?? "", report.line ?? "", report.column ?? ""].join("|"))
    .digest("hex")
    .slice(0, 16);
}
