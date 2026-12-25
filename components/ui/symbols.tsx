/**
 * 操作を表す手描き風の小さな絵（地図・さがす・お気に入り・相談・近況・日曜市カレンダー）。
 * lucide のアイコンと同じ props（className）で差し替えられる。輪郭は ink の太め線、面は絵と同じ色。
 */
import type { SVGProps } from "react";
import { ill } from "@/components/ui/illustrationPalette";

import { brandColors } from "@/lib/design/brandColors";
export type SymbolProps = { className?: string; strokeWidth?: number } & Pick<SVGProps<SVGSVGElement>, "aria-hidden">;

const K = brandColors.ink;
const line = { stroke: K, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function Base({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden focusable="false">
      {children}
    </svg>
  );
}

export function SymbolMap({ className }: SymbolProps) {
  return (
    <Base className={className}>
      <path d="M5 12 L17 8 L31 12 L43 8 L43 36 L31 40 L17 36 L5 40 Z" fill={ill.creamYellow} {...line} />
      <path d="M17 8 L17 36 M31 12 L31 40" {...line} strokeWidth={2.5} />
      <path d="M28 30 C20 22 20 14 26 14 C32 14 32 22 28 30 Z" transform="translate(-2 -2)" fill={ill.vermilion} {...line} strokeWidth={2.5} />
    </Base>
  );
}

export function SymbolSearch({ className }: SymbolProps) {
  return (
    <Base className={className}>
      <circle cx="20" cy="20" r="13" fill={ill.skySoft} {...line} />
      <path d="M17 14 Q21 11 26 14" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
      <path d="M30 30 L42 42" stroke={ill.orange} strokeWidth={7} strokeLinecap="round" />
      <path d="M30 30 L42 42" {...line} strokeWidth={2} opacity={0} />
    </Base>
  );
}

/** filled=false は白地に赤い輪郭だけのハート（お気に入りの「押す前」用） */
export function SymbolHeart({ className, filled = true }: SymbolProps & { filled?: boolean }) {
  if (!filled) {
    return (
      <Base className={className}>
        <path
          d="M24 41 C6 28 6 10 17 10 Q24 10 24 17 Q24 10 31 10 C42 10 42 28 24 41 Z"
          fill="none"
          stroke={ill.vermilion}
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Base>
    );
  }
  return (
    <Base className={className}>
      <path d="M24 41 C6 28 6 10 17 10 Q24 10 24 17 Q24 10 31 10 C42 10 42 28 24 41 Z" fill={ill.vermilion} {...line} />
      <path d="M14 18 q2 -4 6 -4" stroke="#fff" strokeWidth={3} strokeLinecap="round" fill="none" />
    </Base>
  );
}

export function SymbolSparkle({ className }: SymbolProps) {
  return (
    <Base className={className}>
      <circle cx="24" cy="24" r="18" fill={ill.orange} {...line} />
      <path d="M24 12 L27 21 L36 24 L27 27 L24 36 L21 27 L12 24 L21 21 Z" fill={ill.creamYellow} {...line} strokeWidth={2.5} />
    </Base>
  );
}

/** おでかけサポート：方位磁針。ハートと同じ黒い輪郭・丸い面・白いハイライト */
export function SymbolCompass({ className }: SymbolProps) {
  return (
    <Base className={className}>
      <circle cx="24" cy="24" r="17" fill={ill.creamYellow} {...line} />
      <circle cx="24" cy="24" r="11" fill={ill.paper} {...line} strokeWidth={2.5} />
      <path d="M24 16 L28 24 L20 24 Z" fill={ill.vermilion} {...line} strokeWidth={2} />
      <path d="M24 32 L28 24 L20 24 Z" fill={ill.ink} {...line} strokeWidth={2} />
      <path d="M12 16 q2 -3 5 -4" stroke={ill.paper} strokeWidth={3} strokeLinecap="round" fill="none" />
    </Base>
  );
}

export function SymbolNews({ className }: SymbolProps) {
  return (
    <Base className={className}>
      <rect x="7" y="8" width="34" height="32" rx="5" fill="#fff" {...line} />
      <rect x="12" y="13" width="12" height="9" fill={brandColors.primary} stroke={K} strokeWidth={2.5} />
      <path d="M28 14 L36 14 M28 20 L36 20 M12 28 L36 28 M12 34 L30 34" stroke={K} strokeWidth={2.5} strokeLinecap="round" />
    </Base>
  );
}

export function SymbolCalendar({ className }: SymbolProps) {
  return (
    <Base className={className}>
      <rect x="6" y="9" width="36" height="32" rx="6" fill="#fff" {...line} />
      <path d="M6 20 L42 20 L42 15 Q42 9 36 9 L12 9 Q6 9 6 15 Z" fill={ill.vermilion} {...line} />
      <path d="M15 5 L15 12 M33 5 L33 12" {...line} />
      <circle cx="24" cy="31" r="6" fill={brandColors.accent} stroke={K} strokeWidth={2.5} />
    </Base>
  );
}

export function SymbolGrid({ className }: SymbolProps) {
  return (
    <Base className={className}>
      <rect x="7" y="7" width="15" height="15" rx="4" fill={brandColors.accent} {...line} strokeWidth={2.5} />
      <rect x="26" y="7" width="15" height="15" rx="4" fill={brandColors.primary} {...line} strokeWidth={2.5} />
      <rect x="7" y="26" width="15" height="15" rx="4" fill={ill.orange} {...line} strokeWidth={2.5} />
      <rect x="26" y="26" width="15" height="15" rx="4" fill="#fff" {...line} strokeWidth={2.5} />
    </Base>
  );
}

export function SymbolPin({ className }: SymbolProps) {
  return (
    <Base className={className}>
      <ellipse cx="24" cy="41" rx="12" ry="3.5" fill={ill.sand} />
      <path d="M24 39 C10 26 10 8 24 8 C38 8 38 26 24 39 Z" fill={ill.vermilion} {...line} />
      <circle cx="24" cy="21" r="6" fill="#fff" stroke={K} strokeWidth={2.5} />
    </Base>
  );
}
