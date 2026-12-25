// 近況にハートを押したかどうかを、この端末（localStorage）だけで覚える（#1069 判断 G）。
import { createContentMarks } from "./contentMarks";

const reacted = createContentMarks("nicchyo:reacted-contents");

/** この端末でハートを押している投稿か */
export const hasReacted = reacted.has;
/** 押した・外したことを覚える */
export const rememberReacted = reacted.remember;
