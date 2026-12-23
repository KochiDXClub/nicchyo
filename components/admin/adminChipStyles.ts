import { cn } from "@/lib/utils/cn";

/**
 * 絞り込みのピルの見た目（docs/ADMIN_UI.md）。
 * "use client" を付けないファイルに置き、サーバーコンポーネント（リンクでピルを作る画面）からも読めるようにする。
 * ボタンのピルは FilterChip、リンクのピル（?period= などで切り替える）は <Link className={adminChipClass(...)}> を使う。
 */
export function adminChipClass({ active, size = "md" }: { active: boolean; size?: "md" | "sm" }) {
  return cn(
    "inline-flex shrink-0 items-center whitespace-nowrap rounded-chip font-medium transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink focus-visible:ring-offset-2",
    // sm はスマホ幅では指で押せる高さ（44px）を保ち、PC 幅だけ詰める
    size === "md" ? "min-h-tap px-4 text-sm" : "min-h-tap px-3 text-xs sm:min-h-0 sm:py-1",
    active ? "bg-nicchyo-ink text-white" : "bg-nicchyo-ink/[0.06] text-nicchyo-ink/80 hover:bg-nicchyo-ink/10"
  );
}

/**
 * スマホ幅で絞り込みのピルを1行に並べ、はみ出した分は横にスクロールさせるクラス。
 * PC 幅では折り返す。ピルが何段にも積み上がって一覧を押し下げないようにする。
 */
export const adminChipRowClass =
  "-mx-4 -my-1 flex min-w-0 flex-nowrap gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:my-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:py-0";
