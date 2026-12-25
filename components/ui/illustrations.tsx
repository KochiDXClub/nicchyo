/**
 * B「イラスト中心」：手描き風のフラットな SVG イラスト。
 * 絵が意味を運ぶので、文字は絵のそばに短く置く。色はブランドの黄・緑・橙をそのまま使う。
 * title を渡すと role="img" の絵に、省略すると装飾（読み上げない）になる。
 */

import { ill } from "@/components/ui/illustrationPalette";

import { brandColors } from "@/lib/design/brandColors";
export type IllustrationProps = { className?: string; title?: string };

export function TileVegetables({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill={ill.mintSoft} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform="translate(48 52)"><path d="M-30 6 L30 6 L26 32 L-26 32 Z" fill={ill.wood} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M-26 16 L26 16" stroke={brandColors.ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-18 8 L-18 -10 Q-18 -20 -10 -20 Q-2 -20 -2 -10 L-2 8 Z" fill="#fff" stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M-14 -22 Q-20 -34 -22 -38 M-10 -22 L-10 -38 M-6 -22 Q-2 -34 0 -38" stroke={ill.leaf} strokeWidth="4" strokeLinecap="round" fill="none"/>
      <path d="M4 8 L10 -22 L16 8 Z" fill={ill.orange} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M7 -24 L5 -34 M10 -24 L10 -36 M13 -24 L15 -34" stroke={ill.leaf} strokeWidth="3.5" strokeLinecap="round"/>
      <circle cx="24" cy="-2" r="9" fill={ill.vermilion} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M20 -10 l4 3 l4 -3" stroke={ill.leaf} strokeWidth="3" fill="none" strokeLinecap="round"/></g>
    </svg>
  );
}
export function TileFood({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill={ill.peachSoft} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform="translate(48 50)"><path d="M-28 0 L28 0 Q28 28 0 30 Q-28 28 -28 0 Z" fill={ill.vermilion} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M-30 0 L30 0" stroke={brandColors.ink} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-24 -2 Q-24 -22 0 -22 Q24 -22 24 -2 Z" fill="#fff" stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="-8" cy="-12" r="3" fill={brandColors.ink}/><circle cx="6" cy="-14" r="3" fill={brandColors.ink}/><circle cx="14" cy="-8" r="3" fill={brandColors.ink}/>
      <path d="M12 -30 L30 -46 M18 -28 L34 -40" stroke={ill.wood} strokeWidth="4" strokeLinecap="round"/>
      <path d="M-10 -32 q-4 -6 0 -10 q4 -4 0 -10" stroke={ill.orange} strokeWidth="3" fill="none" strokeLinecap="round"/></g>
    </svg>
  );
}
export function TileTools({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill={ill.mistSoft} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform="translate(48 50)"><path d="M-30 20 L22 -26 L30 -18 L-22 28 Z" fill={ill.wood} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M14 -34 Q34 -40 36 -14 Q26 -18 22 -26 Z" fill={ill.steel} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-28 -24 L4 -24 L4 -12 L-28 -12 Z" fill={ill.steel} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" transform="rotate(-18 -12 -18)"/></g>
    </svg>
  );
}
export function TileZakka({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill={ill.peachSoft} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><g transform="translate(46 54)"><path d="M-22 -18 L18 -18 L16 20 Q16 28 8 28 L-12 28 Q-20 28 -20 20 Z" fill="#fff" stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M18 -10 Q34 -10 32 4 Q30 14 16 14" fill="none" stroke={brandColors.ink} strokeWidth="3.5" strokeLinecap="round"/><path d="M-16 -6 L12 -6 L12 4 L-16 4 Z" fill={ill.vermilion}/></g>
    </svg>
  );
}
export function TileShokubutsu({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill={ill.mintSoft} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><g transform="translate(48 54)"><path d="M-18 6 L18 6 L14 30 L-14 30 Z" fill={ill.vermilion} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M0 6 L0 -12" stroke={brandColors.ink} strokeWidth="3.5" strokeLinecap="round"/><path d="M0 -8 Q-24 -10 -22 -30 Q0 -30 0 -8 Z" fill={brandColors.primary} stroke={brandColors.ink} strokeWidth="3" strokeLinejoin="round"/><path d="M0 -14 Q22 -14 22 -34 Q0 -34 0 -14 Z" fill={ill.leaf} stroke={brandColors.ink} strokeWidth="3" strokeLinejoin="round"/></g>
    </svg>
  );
}
export function TileAccessory({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill={ill.creamYellow} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><g transform="translate(48 56)"><circle cx="0" cy="6" r="20" fill="none" stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round"/><circle cx="0" cy="6" r="20" fill="none" stroke={brandColors.accent} strokeWidth="12" opacity=".0"/><circle cx="0" cy="6" r="18" fill="none" stroke={ill.orange} strokeWidth="7"/><path d="M-9 -20 L9 -20 L14 -32 L-14 -32 Z" fill={ill.leaf} stroke={brandColors.ink} strokeWidth="3" strokeLinejoin="round"/></g>
    </svg>
  );
}
export function TileTezukuri({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill={ill.lilacSoft} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><g transform="translate(46 52)"><circle cx="0" cy="4" r="24" fill={ill.lavender} stroke={brandColors.ink} strokeWidth="3"/><path d="M-20 -8 Q0 4 20 -8 M-23 6 Q0 18 23 6 M-14 -18 Q0 -4 14 -18" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/><path d="M20 20 Q34 26 30 36" fill="none" stroke={brandColors.ink} strokeWidth="3.5" strokeLinecap="round"/></g>
    </svg>
  );
}
export function EmptyBasket({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 200 160" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <ellipse cx="100" cy="140" rx="64" ry="8" fill={ill.sand}/>
      <path d="M40 70 Q40 62 48 62 L152 62 Q160 62 160 70 L148 132 Q146 140 138 140 L62 140 Q54 140 52 132 Z" fill={ill.wood} stroke={brandColors.ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M50 84 L150 84 M54 104 L146 104 M58 124 L142 124" stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M80 62 L80 140 M100 62 L100 140 M120 62 L120 140" stroke={ill.woodDark} strokeWidth="3"/>
      <path d="M58 62 Q100 8 142 62" fill="none" stroke={brandColors.ink} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M100 54 C84 38 84 18 100 18 C106 18 100 28 100 28 C100 28 94 18 100 18" fill="none"/>
      <g transform="translate(100 46)"><path d="M0 0 C-22 -18 -22 -40 -8 -40 Q0 -40 0 -32 Q0 -40 8 -40 C22 -40 22 -18 0 0 Z" fill={ill.vermilion} stroke={brandColors.ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><path d="M-10 -32 q3 -4 7 -3" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none"/></g>
      <path d="M30 40 l4 -8 l4 8 l-4 8 Z" fill={brandColors.accent} stroke={brandColors.ink} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M168 56 l3 -6 l3 6 l-3 6 Z" fill={brandColors.primary} stroke={brandColors.ink} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="26" cy="96" r="4" fill={ill.orange}/>
    </svg>
  );
}
export function EmptyStall({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 200 160" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <ellipse cx="100" cy="144" rx="70" ry="7" fill={ill.sand}/>
      <path d="M30 52 L170 52 L158 22 L42 22 Z" fill={ill.vermilion} stroke={brandColors.ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><path d="M60 52 L66 22 L86 22 L84 52 Z M116 52 L114 22 L134 22 L140 52 Z" fill="#fff" stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M30 52 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q0 0 0 0" fill={ill.vermilion} stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <line x1="42" y1="22" x2="42" y2="140" stroke={brandColors.ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><line x1="158" y1="22" x2="158" y2="140" stroke={brandColors.ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="36" y="100" width="128" height="40" rx="4" fill={ill.wood} stroke={brandColors.ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform="translate(100 98)"><path d="M0 0 C-16 -12 -16 -28 -6 -28 Q0 -28 0 -22 Q0 -28 6 -28 C16 -28 16 -12 0 0 Z" fill={brandColors.accent} stroke={brandColors.ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></g>
      <path d="M60 112 L140 112" stroke={brandColors.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 8"/>
    </svg>
  );
}
