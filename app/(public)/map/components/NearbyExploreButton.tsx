'use client';

import { SymbolSparkle } from '@/components/ui';
import { useT } from '@/lib/i18n/LocaleContext';
import { cn } from '@/lib/utils/cn';
import MapBottomPrompt, { MAP_BOTTOM_PROMPT_BUTTON_CLASS } from './MapBottomPrompt';

/**
 * NearbyExploreButton
 *
 * マップ操作が静止したときにボヤっとフェード表示される
 * 「このへん、なにがある？」ボタン。表示条件は
 * useNearbyPromptVisibility が管理し、ここは見た目のみ担当する。
 */

export default function NearbyExploreButton({
  visible,
  onClick,
}: {
  visible: boolean;
  onClick: () => void;
}) {
  const t = useT();
  return (
    <MapBottomPrompt visible={visible}>
      {/* 1 行に収めた丸いボタン。2 行に折ると地図の上で吹き出しのように見え、押せるものに見えにくい */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        tabIndex={visible ? 0 : -1}
        className={cn(MAP_BOTTOM_PROMPT_BUTTON_CLASS, 'bg-white pl-1.5 pr-4 text-nicchyo-ink ')}
      >
        <SymbolSparkle className="h-9 w-9" />
        {t('このへん、なにがある？')}
      </button>
    </MapBottomPrompt>
  );
}
