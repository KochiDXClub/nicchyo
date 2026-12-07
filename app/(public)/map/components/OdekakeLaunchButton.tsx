'use client';

/**
 * OdekakeLaunchButton
 *
 * マップ上から「おでかけサポート」を開くボタン。/facilities へ移動しなくても、
 * その場でお手洗い・休けい・のりものの案内を始められる。
 * 現在地ボタンと同じ高さの左側に置き、同じ大きさ・同じ影で対にする。
 */

import { cn } from '@/lib/utils/cn';
import { SymbolCompass } from '@/components/ui';

export default function OdekakeLaunchButton({
  top,
  onClick,
  className,
}: {
  top: number;
  onClick: () => void;
  /** 外枠に足すクラス（地図をパンしているあいだ隠す、など） */
  className?: string;
}) {
  return (
    <div
      className={cn('absolute left-3 z-[1001] lg:left-4', className)}
      style={{ top }}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        aria-label="おでかけサポートを開く"
        className="sticker flex min-h-[3rem] items-center gap-2 rounded-chip bg-sun py-1.5 pl-2 pr-5 text-nicchyo-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
      >
        <SymbolCompass className="h-8 w-8 shrink-0 -my-1" />
        <span className="text-sm font-black leading-none">おでかけ</span>
      </button>
    </div>
  );
}
