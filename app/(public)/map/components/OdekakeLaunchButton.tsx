'use client';

/**
 * OdekakeLaunchButton
 *
 * マップ上から「おでかけサポート」を開くボタン。/facilities へ移動しなくても、
 * その場でお手洗い・休けい・のりものの案内を始められる。
 * 検索バーの下で「カテゴリーで絞る」と同じ行に並べる（GenreFilter の trailing）。
 * 見た目は MAP_QUIET_CONTROL_CLASS で揃え、周りを抑える。
 */

import type { Ref } from 'react';
import { cn } from '@/lib/utils/cn';
import { SymbolCompass } from '@/components/ui';
import { MAP_QUIET_CONTROL_CLASS } from './mapControlStyles';

export default function OdekakeLaunchButton({
  onClick,
  className,
  buttonRef,
}: {
  onClick: () => void;
  className?: string;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label="おでかけサポートを開く"
      className={cn(MAP_QUIET_CONTROL_CLASS, 'pl-1.5', className)}
    >
      <SymbolCompass className="h-6 w-6 shrink-0" />
      <span className="leading-none">おでかけ</span>
    </button>
  );
}
