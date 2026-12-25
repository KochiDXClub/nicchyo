/**
 * 地図の上に浮かぶ操作（カテゴリー・おでかけ）の「控えめな」見た目。
 * 太い輪郭と固い影（sticker）は主役のボタン用に残し、周りの操作は薄い枠と軽い影に抑える。
 * 高さ・枠・余白をここで揃える。
 */
export const MAP_QUIET_CONTROL_CLASS =
  'flex min-h-tap min-w-tap shrink-0 items-center gap-1.5 whitespace-nowrap rounded-chip border border-line bg-white px-3 text-sm font-bold text-nicchyo-ink shadow-chip transition-colors hover:bg-nicchyo-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';
