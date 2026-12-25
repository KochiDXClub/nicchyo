'use client';

/**
 * OdekakeLaunchButton
 *
 * マップ上から「おでかけサポート」を開くボタン。/facilities へ移動しなくても、
 * その場でお手洗いを探せる。
 * 検索バーの下で「カテゴリーで絞る」と同じ行に並べる（GenreFilter の trailing）。
 * 見た目は MAP_QUIET_CONTROL_CLASS で揃え、周りを抑える。
 */

import type { Ref } from 'react';
import { cn } from '@/lib/utils/cn';
import { useT } from '@/lib/i18n/LocaleContext';
import SpotKindIcon from './SpotKindIcon';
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
  const t = useT();
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={t('トイレを探す')}
      className={cn(MAP_QUIET_CONTROL_CLASS, 'pl-1.5', className)}
    >
      <SpotKindIcon kind="restroom" size={24} />
      <span className="leading-none">{t('トイレを探す')}</span>
    </button>
  );
}
