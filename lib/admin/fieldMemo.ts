/** 現場登録のメモの上限（文字数）。DB の check と揃える */
export const FIELD_MEMO_MAX_LENGTH = 2000;

export type ParsedFieldMemo = { ok: true; value: string | null } | { ok: false; error: string };

/**
 * メモの入力を検査する。前後の空白は落とし、空はメモを消す（null）。
 * 制御文字（改行以外）は受け付けない。
 */
export function parseFieldMemo(body: unknown): ParsedFieldMemo {
  if (!body || typeof body !== "object") return { ok: false, error: "入力が正しくありません" };
  const raw = (body as { memo?: unknown }).memo;
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "メモは文字で入力してください" };
  const value = raw.replace(/\r\n/g, "\n").trim();
  if ([...value].length > FIELD_MEMO_MAX_LENGTH) {
    return { ok: false, error: `メモは${FIELD_MEMO_MAX_LENGTH}文字以内で入力してください` };
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
    return { ok: false, error: "メモに使えない文字が含まれています" };
  }
  return { ok: true, value: value.length > 0 ? value : null };
}
