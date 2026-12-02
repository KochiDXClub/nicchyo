import { describe, expect, it } from "vitest";
import { FIELD_MEMO_MAX_LENGTH, parseFieldMemo } from "./fieldMemo";

describe("parseFieldMemo", () => {
  it("前後の空白を落として保存する", () => {
    expect(parseFieldMemo({ memo: "  雨の日は休み  \r\n" })).toEqual({ ok: true, value: "雨の日は休み" });
  });

  it("空・空白だけはメモを消す（null）", () => {
    expect(parseFieldMemo({ memo: "   " })).toEqual({ ok: true, value: null });
    expect(parseFieldMemo({})).toEqual({ ok: true, value: null });
  });

  it("文字以外や上限超えは拒否する", () => {
    expect(parseFieldMemo({ memo: 3 }).ok).toBe(false);
    expect(parseFieldMemo({ memo: "あ".repeat(FIELD_MEMO_MAX_LENGTH + 1) }).ok).toBe(false);
    expect(parseFieldMemo({ memo: "あ".repeat(FIELD_MEMO_MAX_LENGTH) }).ok).toBe(true);
  });

  it("制御文字は拒否する", () => {
    expect(parseFieldMemo({ memo: "a\u0000b" }).ok).toBe(false);
  });
});
