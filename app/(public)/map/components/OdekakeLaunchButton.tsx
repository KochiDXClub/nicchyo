'use client';

/**
 * OdekakeLaunchButton
 *
 * マップ上から「おでかけサポート」を開くボタン。/facilities へ移動しなくても、
 * その場でお手洗い・休けい・のりものの案内を始められる。
 * 現在地ボタンと同じ高さの左側に置き、同じ大きさ・同じ影で対にする。
 */

import { Navigation } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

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
        className="flex min-h-tap items-center gap-2 rounded-full border-2 border-nicchyo-ink bg-white py-2 pl-3 pr-4 text-nicchyo-ink transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink focus-visible:ring-offset-2"
      >
        <Navigation size={16} aria-hidden />
        <span className="text-base font-black leading-none">おでかけ</span>
      </button>
    </div>
  );
}
