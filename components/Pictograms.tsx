/**
 * 空の画面に置く絵文字がわりの絵。線は黒ひとつ、色は緑ひとつ（currentColor が線）。
 */
const base = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

/** お気に入りが空：ハートの入った買い物袋 */
export function FavoriteBagPictogram({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 160" {...base} className={className}>
      <path d="M44 56h112l-8 88H52z" fill="#fff" />
      <path d="M76 56c0-24 48-24 48 0" />
      <path d="M100 118c-22-14-26-26-18-34 7-6 15-2 18 4 3-6 11-10 18-4 8 8 4 20-18 34z" fill="#7ED957" strokeWidth={5} />
    </svg>
  );
}

/** 店の情報が空：「？」の札がかかった屋台 */
export function ShopUnknownPictogram({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 160" {...base} className={className}>
      <path d="M20 144h160" />
      <path d="M36 144V86M164 144V86" />
      <path d="M26 86 42 54h116l16 32z" fill="#fff" />
      <path d="M26 86q9 12 18 0q9 12 18 0q9 12 18 0q9 12 18 0q9 12 18 0q9 12 18 0q9 12 18 0q9 12 18 0" strokeWidth={5} />
      <circle cx="100" cy="116" r="20" fill="#7ED957" stroke="none" />
      <path d="M92 110a8 8 0 1 1 12 7c-3 2-4 3-4 6M100 130v.5" strokeWidth={5} />
    </svg>
  );
}
