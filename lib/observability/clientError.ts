/**
 * 来訪者のブラウザで起きた JavaScript エラーの報告（クライアント → /api/client-errors）の形と整形。
 *
 * 個人情報・トークンを持ち込まないため、サーバー側でも必ずここで作り直す:
 * - パスは「クエリ・ハッシュなし」にし、/claim /join（トークン入り）は載せない
 * - メッセージ・ファイル名の URL からクエリ・ハッシュを外し、長さを切る
 * - スタックは送らない。ファイル名（basename）と行・列だけ
 * 端末を見分ける ID は持たない。
 */

import { isSecretTokenPath } from "@/lib/analytics/secretPaths";

export type ClientErrorKind = "error" | "unhandledrejection";

export type ClientErrorReport = {
  kind: ClientErrorKind;
  message: string;
  /** エラーが起きたファイル名（basename）。分からなければ null */
  source: string | null;
  line: number | null;
  column: number | null;
  /** 発生したページのパス（クエリなし）。トークン入りのパスは null */
  path: string | null;
};

const MAX_MESSAGE = 300;

function stripUrlQuery(text: string): string {
  return text.replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, "$1");
}

function basename(source: string): string {
  const withoutQuery = source.split(/[?#]/)[0] ?? "";
  return (withoutQuery.split("/").pop() ?? "").slice(0, 120);
}

function toInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 1e7 ? value : null;
}

/** 受け取った JSON を検証して作り直す。形が違えば null（呼び出し側は 400） */
export function parseClientError(input: unknown): ClientErrorReport | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (raw.kind !== "error" && raw.kind !== "unhandledrejection") return null;
  if (typeof raw.message !== "string" || raw.message.trim() === "") return null;

  let path: string | null = null;
  if (typeof raw.path === "string" && raw.path.startsWith("/")) {
    const cleaned = (raw.path.split(/[?#]/)[0] ?? "").slice(0, 200);
    path = isSecretTokenPath(cleaned) ? null : cleaned;
  }

  return {
    kind: raw.kind,
    message: stripUrlQuery(raw.message).slice(0, MAX_MESSAGE),
    source: typeof raw.source === "string" && raw.source ? basename(raw.source) : null,
    line: toInt(raw.line),
    column: toInt(raw.column),
    path,
  };
}
