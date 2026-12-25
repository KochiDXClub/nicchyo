// 近況ごとの「押した」「見た」を、この端末（localStorage）だけで覚える。
// サーバーには来訪者の ID を送らず、件数の増減だけを送る（#1069 判断 G）。
// 端末のデータを消すと、もう一度押せる・もう一度数えられる（引き換えとして決定済み）。

/** 覚えておく投稿の上限。古いものから忘れる（近況は公開期間が限られているため） */
export const CONTENT_MARKS_MAX = 500;

export type ContentMarks = {
  has: (contentId: string) => boolean;
  /** 覚える（on）か忘れる。保存できなくても画面は止めない */
  remember: (contentId: string, on: boolean) => void;
};

export function createContentMarks(storageKey: string): ContentMarks {
  const read = (): string[] => {
    if (typeof window === "undefined") return [];
    try {
      const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
    } catch {
      return [];
    }
  };

  return {
    has: (contentId) => read().includes(contentId),
    remember: (contentId, on) => {
      if (typeof window === "undefined") return;
      const rest = read().filter((id) => id !== contentId);
      const next = on ? [...rest, contentId].slice(-CONTENT_MARKS_MAX) : rest;
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // 容量超過・プライベートモードなど
      }
    },
  };
}
