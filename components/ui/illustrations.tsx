/**
 * B「イラスト中心」：手描き風のフラットな SVG イラスト。
 * 絵が意味を運ぶので、文字は絵のそばに短く置く。色はブランドの黄・緑・橙をそのまま使う。
 * title を渡すと role="img" の絵に、省略すると装飾（読み上げない）になる。
 */

export type IllustrationProps = { className?: string; title?: string };

export function HeroIllustration({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 360 220" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect width="360" height="220" fill="#BFE6F5"/><circle cx="300" cy="44" r="22" fill="#FFDE59" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><line x1="327" y1="44" x2="334" y2="44" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><line x1="319.09188309203677" y1="63.09188309203678" x2="324.04163056034264" y2="68.04163056034261" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><line x1="300" y1="71" x2="300" y2="78" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><line x1="280.90811690796323" y1="63.09188309203678" x2="275.95836943965736" y2="68.04163056034261" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><line x1="273" y1="44" x2="266" y2="44.00000000000001" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><line x1="280.90811690796323" y1="24.90811690796322" x2="275.95836943965736" y2="19.958369439657385" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><line x1="300" y1="17" x2="300" y2="10" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><line x1="319.09188309203677" y1="24.908116907963212" x2="324.0416305603426" y2="19.95836943965738" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path transform="translate(30 30) scale(1)" d="M0 14 q-10 0 -10 -9 q0 -9 10 -9 q4 -10 16 -6 q10 -6 18 2 q12 0 12 11 q0 11 -12 11 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><path transform="translate(200 56) scale(0.8)" d="M0 14 q-10 0 -10 -9 q0 -9 10 -9 q4 -10 16 -6 q10 -6 18 2 q12 0 12 11 q0 11 -12 11 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M0 118 L360 118 L360 220 L0 220 Z" fill="#CFE9A8"/>
      <g transform="translate(180 78) scale(1.1)">
      <path d="M-34 30 L-28 6 L28 6 L34 30 Z" fill="#B9B3A6" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="-22" y="-8" width="44" height="14" fill="#fff" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -8 L0 -22 L30 -8 Z" fill="#5A5A5A" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="-13" y="-30" width="26" height="12" fill="#fff" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-20 -30 L0 -46 L20 -30 Z" fill="#5A5A5A" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-5 -46 L0 -56 L5 -46" fill="#FFDE59" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="-4" y="-26" width="8" height="6" fill="#3A3A3A"/><rect x="-14" y="-4" width="7" height="7" fill="#3A3A3A"/><rect x="7" y="-4" width="7" height="7" fill="#3A3A3A"/>
      </g><g transform="translate(40 98) scale(1)"><rect x="-4" y="0" width="8" height="22" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="0" cy="-8" r="20" fill="#3E9B3A" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="-10" cy="-2" r="9" fill="#7ED957" opacity=".7"/></g><g transform="translate(322 98) scale(1)"><rect x="-4" y="0" width="8" height="22" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="0" cy="-8" r="20" fill="#3E9B3A" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="-10" cy="-2" r="9" fill="#7ED957" opacity=".7"/></g><g transform="translate(92 104) scale(0.7)"><rect x="-4" y="0" width="8" height="22" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="0" cy="-8" r="20" fill="#3E9B3A" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="-10" cy="-2" r="9" fill="#7ED957" opacity=".7"/></g><g transform="translate(270 104) scale(0.7)"><rect x="-4" y="0" width="8" height="22" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="0" cy="-8" r="20" fill="#3E9B3A" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="-10" cy="-2" r="9" fill="#7ED957" opacity=".7"/></g>
      <path d="M168 112 L192 112 L350 220 L10 220 Z" fill="#EBDDB8" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M180 116 L180 124 M180 134 L180 148 M180 160 L180 182 M180 196 L180 220" stroke="#FFDE59" strokeWidth="5" strokeLinecap="round"/>
      <g transform="translate(98 150) scale(0.62)">
      <rect x="-24" y="-12" width="48" height="24" rx="2" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="-12" cy="-14" r="6" fill="#E8553D" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="0" cy="-15" r="6" fill="#7ED957" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="-14" r="6" fill="#FFDE59" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -22 L30 -22 L25 -44 L-25 -44 Z" fill="#E8553D" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-20 -22 L-17 -44 L-6 -44 L-9 -22 Z M6 -22 L5 -44 L16 -44 L19 -22 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -22 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0" fill="#E8553D" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      </g><g transform="translate(262 150) scale(0.62)">
      <rect x="-24" y="-12" width="48" height="24" rx="2" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="-12" cy="-14" r="6" fill="#E8553D" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="0" cy="-15" r="6" fill="#7ED957" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="-14" r="6" fill="#FFDE59" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -22 L30 -22 L25 -44 L-25 -44 Z" fill="#3E9B3A" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-20 -22 L-17 -44 L-6 -44 L-9 -22 Z M6 -22 L5 -44 L16 -44 L19 -22 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -22 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0" fill="#3E9B3A" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      </g><g transform="translate(70 196) scale(0.9)">
      <rect x="-24" y="-12" width="48" height="24" rx="2" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="-12" cy="-14" r="6" fill="#E8553D" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="0" cy="-15" r="6" fill="#7ED957" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="-14" r="6" fill="#FFDE59" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -22 L30 -22 L25 -44 L-25 -44 Z" fill="#F59A23" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-20 -22 L-17 -44 L-6 -44 L-9 -22 Z M6 -22 L5 -44 L16 -44 L19 -22 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -22 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0" fill="#F59A23" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      </g><g transform="translate(292 196) scale(0.9)">
      <rect x="-24" y="-12" width="48" height="24" rx="2" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="-12" cy="-14" r="6" fill="#E8553D" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="0" cy="-15" r="6" fill="#7ED957" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="-14" r="6" fill="#FFDE59" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -22 L30 -22 L25 -44 L-25 -44 Z" fill="#3F8FD2" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-20 -22 L-17 -44 L-6 -44 L-9 -22 Z M6 -22 L5 -44 L16 -44 L19 -22 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-30 -22 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0 q5 8 10 0" fill="#3F8FD2" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      </g>
      <g transform="translate(150 168)"><circle cx="0" cy="-12" r="5" fill="#F2C9A0" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M-6 8 q0 -16 6 -16 q6 0 6 16 Z" fill="#8E6BC1" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></g><g transform="translate(214 176)"><circle cx="0" cy="-12" r="5" fill="#F2C9A0" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M-6 8 q0 -16 6 -16 q6 0 6 16 Z" fill="#E8553D" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></g>
    </svg>
  );
}
export function TileVegetables({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill="#DDF5C6" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform="translate(48 52)"><path d="M-30 6 L30 6 L26 32 L-26 32 Z" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M-26 16 L26 16" stroke="#3A3A3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-18 8 L-18 -10 Q-18 -20 -10 -20 Q-2 -20 -2 -10 L-2 8 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M-14 -22 Q-20 -34 -22 -38 M-10 -22 L-10 -38 M-6 -22 Q-2 -34 0 -38" stroke="#3E9B3A" strokeWidth="4" strokeLinecap="round" fill="none"/>
      <path d="M4 8 L10 -22 L16 8 Z" fill="#F59A23" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M7 -24 L5 -34 M10 -24 L10 -36 M13 -24 L15 -34" stroke="#3E9B3A" strokeWidth="3.5" strokeLinecap="round"/>
      <circle cx="24" cy="-2" r="9" fill="#E8553D" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M20 -10 l4 3 l4 -3" stroke="#3E9B3A" strokeWidth="3" fill="none" strokeLinecap="round"/></g>
    </svg>
  );
}
export function TileFood({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill="#FFE3C2" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform="translate(48 50)"><path d="M-28 0 L28 0 Q28 28 0 30 Q-28 28 -28 0 Z" fill="#E8553D" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M-30 0 L30 0" stroke="#3A3A3A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-24 -2 Q-24 -22 0 -22 Q24 -22 24 -2 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="-8" cy="-12" r="3" fill="#3A3A3A"/><circle cx="6" cy="-14" r="3" fill="#3A3A3A"/><circle cx="14" cy="-8" r="3" fill="#3A3A3A"/>
      <path d="M12 -30 L30 -46 M18 -28 L34 -40" stroke="#C98F4E" strokeWidth="4" strokeLinecap="round"/>
      <path d="M-10 -32 q-4 -6 0 -10 q4 -4 0 -10" stroke="#F59A23" strokeWidth="3" fill="none" strokeLinecap="round"/></g>
    </svg>
  );
}
export function TileTools({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill="#E4E9F0" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform="translate(48 50)"><path d="M-30 20 L22 -26 L30 -18 L-22 28 Z" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M14 -34 Q34 -40 36 -14 Q26 -18 22 -26 Z" fill="#B7BEC9" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M-28 -24 L4 -24 L4 -12 L-28 -12 Z" fill="#B7BEC9" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" transform="rotate(-18 -12 -18)"/></g>
    </svg>
  );
}
export function TileZakka({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill="#FFE3C2" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><g transform="translate(46 54)"><path d="M-22 -18 L18 -18 L16 20 Q16 28 8 28 L-12 28 Q-20 28 -20 20 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M18 -10 Q34 -10 32 4 Q30 14 16 14" fill="none" stroke="#3A3A3A" strokeWidth="3.5" strokeLinecap="round"/><path d="M-16 -6 L12 -6 L12 4 L-16 4 Z" fill="#E8553D"/></g>
    </svg>
  );
}
export function TileShokubutsu({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill="#DDF5C6" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><g transform="translate(48 54)"><path d="M-18 6 L18 6 L14 30 L-14 30 Z" fill="#E8553D" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M0 6 L0 -12" stroke="#3A3A3A" strokeWidth="3.5" strokeLinecap="round"/><path d="M0 -8 Q-24 -10 -22 -30 Q0 -30 0 -8 Z" fill="#7ED957" stroke="#3A3A3A" strokeWidth="3" strokeLinejoin="round"/><path d="M0 -14 Q22 -14 22 -34 Q0 -34 0 -14 Z" fill="#3E9B3A" stroke="#3A3A3A" strokeWidth="3" strokeLinejoin="round"/></g>
    </svg>
  );
}
export function TileAccessory({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill="#FFF3C4" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><g transform="translate(48 56)"><circle cx="0" cy="6" r="20" fill="none" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round"/><circle cx="0" cy="6" r="20" fill="none" stroke="#FFDE59" strokeWidth="12" opacity=".0"/><circle cx="0" cy="6" r="18" fill="none" stroke="#F59A23" strokeWidth="7"/><path d="M-9 -20 L9 -20 L14 -32 L-14 -32 Z" fill="#3E9B3A" stroke="#3A3A3A" strokeWidth="3" strokeLinejoin="round"/></g>
    </svg>
  );
}
export function TileTezukuri({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 96 96" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <rect x="3" y="3" width="90" height="90" rx="26" fill="#E7DDF5" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><g transform="translate(46 52)"><circle cx="0" cy="4" r="24" fill="#8E6BC1" stroke="#3A3A3A" strokeWidth="3"/><path d="M-20 -8 Q0 4 20 -8 M-23 6 Q0 18 23 6 M-14 -18 Q0 -4 14 -18" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/><path d="M20 20 Q34 26 30 36" fill="none" stroke="#3A3A3A" strokeWidth="3.5" strokeLinecap="round"/></g>
    </svg>
  );
}
export function EmptyBasket({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 200 160" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <ellipse cx="100" cy="140" rx="64" ry="8" fill="#EBDDB8"/>
      <path d="M40 70 Q40 62 48 62 L152 62 Q160 62 160 70 L148 132 Q146 140 138 140 L62 140 Q54 140 52 132 Z" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M50 84 L150 84 M54 104 L146 104 M58 124 L142 124" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M80 62 L80 140 M100 62 L100 140 M120 62 L120 140" stroke="#A7743A" strokeWidth="3"/>
      <path d="M58 62 Q100 8 142 62" fill="none" stroke="#3A3A3A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M100 54 C84 38 84 18 100 18 C106 18 100 28 100 28 C100 28 94 18 100 18" fill="none"/>
      <g transform="translate(100 46)"><path d="M0 0 C-22 -18 -22 -40 -8 -40 Q0 -40 0 -32 Q0 -40 8 -40 C22 -40 22 -18 0 0 Z" fill="#E8553D" stroke="#3A3A3A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><path d="M-10 -32 q3 -4 7 -3" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none"/></g>
      <path d="M30 40 l4 -8 l4 8 l-4 8 Z" fill="#FFDE59" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M168 56 l3 -6 l3 6 l-3 6 Z" fill="#7ED957" stroke="#3A3A3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="26" cy="96" r="4" fill="#F59A23"/>
    </svg>
  );
}
export function EmptyStall({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 200 160" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <ellipse cx="100" cy="144" rx="70" ry="7" fill="#EBDDB8"/>
      <path d="M30 52 L170 52 L158 22 L42 22 Z" fill="#E8553D" stroke="#3A3A3A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><path d="M60 52 L66 22 L86 22 L84 52 Z M116 52 L114 22 L134 22 L140 52 Z" fill="#fff" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M30 52 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q10 14 20 0 q0 0 0 0" fill="#E8553D" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <line x1="42" y1="22" x2="42" y2="140" stroke="#3A3A3A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><line x1="158" y1="22" x2="158" y2="140" stroke="#3A3A3A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="36" y="100" width="128" height="40" rx="4" fill="#C98F4E" stroke="#3A3A3A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <g transform="translate(100 84)"><path d="M0 0 C-16 -12 -16 -28 -6 -28 Q0 -28 0 -22 Q0 -28 6 -28 C16 -28 16 -12 0 0 Z" fill="#FFDE59" stroke="#3A3A3A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></g>
      <path d="M60 112 L140 112" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 8"/>
    </svg>
  );
}
export function GrandmaFace({ className, title }: IllustrationProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <circle cx="60" cy="60" r="56" fill="#FFE9B5"/><circle cx="60" cy="18" r="13" fill="#E9E6E0" stroke="#3A3A3A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M26 66 Q22 22 60 24 Q98 22 94 66 Q92 40 60 40 Q28 40 26 66 Z" fill="#E9E6E0" stroke="#3A3A3A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      <ellipse cx="60" cy="68" rx="32" ry="34" fill="#F7D4B0" stroke="#3A3A3A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M28 58 Q30 30 60 28 Q90 30 92 58 Q80 42 60 42 Q40 42 28 58 Z" fill="#E9E6E0" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="47" cy="66" r="3.5" fill="#3A3A3A"/><circle cx="73" cy="66" r="3.5" fill="#3A3A3A"/>
      <circle cx="40" cy="78" r="6" fill="#F4A28C" opacity=".7"/><circle cx="80" cy="78" r="6" fill="#F4A28C" opacity=".7"/>
      <path d="M50 84 Q60 94 70 84" stroke="#3A3A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
      <path d="M30 100 Q60 120 90 100 L96 118 L24 118 Z" fill="#8E6BC1" stroke="#3A3A3A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
