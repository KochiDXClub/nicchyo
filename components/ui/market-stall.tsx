import { cn } from "@/lib/utils/cn";

/**
 * 空の状態に置く、日よけの屋台のイラスト（A案 写真中心）。
 * 写真が無い画面で、写真の代わりに「ここは日曜市」と伝える。色はトークンと同じ値。
 * 3案（日よけの屋台 / 旗の飾りと札 / 屋台のピン）を描いて見比べ、屋台の絵だけを残した。
 */
export function MarketStall({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 160" role="img" aria-label="日よけのある屋台" className={cn("h-auto w-full", className)}>
      <rect x="30" y="58" width="6" height="86" fill="#14402B" />
      <rect x="164" y="58" width="6" height="86" fill="#14402B" />
      <path d="M20 58 L40 20 H160 L180 58 Z" fill="#14402B" />
      <path d="M40 20 H62 L58 58 H20Z M84 20 H106 L102 58 H66Z M128 20 H150 L146 58 H110Z" fill="#FFFDF6" />
      <path
        d="M20 58 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0"
        fill="#F5B83D"
      />
      <rect x="24" y="100" width="152" height="44" rx="6" fill="#DCE8DC" stroke="#14402B" strokeWidth="5" />
      <circle cx="100" cy="84" r="14" fill="#F5B83D" stroke="#14402B" strokeWidth="4" />
      <circle cx="64" cy="88" r="10" fill="#F5B83D" stroke="#14402B" strokeWidth="4" />
      <circle cx="136" cy="88" r="10" fill="#FFFDF6" stroke="#14402B" strokeWidth="4" />
    </svg>
  );
}
