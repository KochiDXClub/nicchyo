// 近況にハートを押したかどうかを、この端末（localStorage）だけで覚える。
// サーバーには来訪者の ID を送らず、件数の増減だけを送る（#1069 判断 G）。
// 端末のデータを消すと、もう一度押せる（引き換えとして決定済み）。

const STORAGE_KEY = "nicchyo:reacted-contents";
/** 覚えておく投稿の上限。古いものから忘れる（近況は公開期間が限られているため） */
export const REACTED_CONTENTS_MAX = 500;

function read(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** この端末でハートを押している投稿か */
export function hasReacted(contentId: string): boolean {
  return read().includes(contentId);
}

/** 押した・外したことを覚える。保存できなくても画面は止めない */
export function rememberReacted(contentId: string, reacted: boolean): void {
  if (typeof window === "undefined") return;
  const rest = read().filter((id) => id !== contentId);
  const next = reacted ? [...rest, contentId].slice(-REACTED_CONTENTS_MAX) : rest;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 容量超過・プライベートモードなど
  }
}
