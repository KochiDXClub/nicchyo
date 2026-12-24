// 近況（ストーリー）を「見た」と記録するクライアントヘルパー。
// 見たかどうかはこの端末だけで覚え、1 投稿につき 1 回だけ送る。サーバーには来訪者の ID を送らない（#1069 判断 G）。
// 失敗しても見る邪魔はしない（覚えないので、次に開いたときにもう一度送る）。

import { createContentMarks } from "./contentMarks";

const viewed = createContentMarks("nicchyo:viewed-contents");

/** 近況を見たことを記録する。結果は待たず、失敗は無視する */
export function recordStoryView(contentId: string): void {
  if (viewed.has(contentId)) return;
  void fetch(`/api/stories/${encodeURIComponent(contentId)}/views`, {
    method: "POST",
    keepalive: true,
  })
    .then((res) => {
      if (res.ok) viewed.remember(contentId, true);
    })
    .catch(() => {});
}
