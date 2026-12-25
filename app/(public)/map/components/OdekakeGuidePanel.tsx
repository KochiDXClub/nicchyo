'use client';

import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { ChevronRight, LocateFixed, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { useLocale, useT } from '@/lib/i18n/LocaleContext';
import { describeRouteStep } from '@/lib/guide/routeText';
import { cn } from '@/lib/utils/cn';
import type { MapSpot } from '@/lib/spots';
import type { OdekakeGuide } from '../hooks/useOdekakeGuide';
import SpotKindIcon from './SpotKindIcon';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

const locationMessages: Record<OdekakeGuide['geoStatus'], string> = {
  checking: '位置情報を確認中',
  prompt: '近くのお手洗いを探すには、現在地を使ってください。',
  requesting: '現在地を取得中',
  denied: '位置情報が許可されていません。ブラウザや端末の設定で許可してください。',
  error: '位置情報を取得できませんでした。',
  unsupported: 'この端末では位置情報を使えません。',
  granted: '',
};

export default function OdekakeGuidePanel({ guide, hidden, onOpenSpot, onNavigateSpot, onClose, closeButtonRef }: {
  guide: OdekakeGuide;
  hidden?: boolean;
  onOpenSpot: (spot: MapSpot) => void;
  onNavigateSpot?: (spot: MapSpot) => void;
  onClose: () => void;
  closeButtonRef?: Ref<HTMLButtonElement>;
}) {
  const t = useT();
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const firstCandidate = useRef<HTMLButtonElement>(null);
  const wasHidden = useRef(false);
  const restrooms = guide.ranked.filter((entry) => entry.spot.kind === 'restroom');
  const selected = guide.selected?.spot.kind === 'restroom' ? guide.selected : guide.recommendation ?? restrooms[0];
  const others = restrooms.filter((entry) => entry.spot.id !== selected?.spot.id);
  const canRequest = ['prompt', 'error'].includes(guide.geoStatus) || guide.inaccurateLocation;
  const locationStatus = useRef<HTMLParagraphElement>(null);
  const locationActionInitiated = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const extraCandidatesId = useId();
  const route = guide.preview?.route;
  const direction = route?.steps.find((step) => step.kind === 'straight' || step.kind === 'turn-left' || step.kind === 'turn-right');

  const locationAvailable = Boolean(guide.origin && !guide.inaccurateLocation && !guide.outsideMarket);
  useEffect(() => {
    if (!locationActionInitiated.current || !locationAvailable) return;
    locationActionInitiated.current = false;
    if (document.activeElement === document.body) {
      (firstCandidate.current ?? heading.current)?.focus({ preventScroll: true });
    }
  }, [locationAvailable]);

  useEffect(() => {
    if (wasHidden.current && !hidden && !guide.navigating) firstCandidate.current?.focus({ preventScroll: true });
    wasHidden.current = Boolean(hidden);
  }, [hidden, guide.navigating]);

  if (hidden || guide.navigating) return null;

  const candidate = (entry: NonNullable<typeof selected>, highlighted: boolean) => (
    <li key={entry.spot.id}>
      <button
        type="button"
        ref={highlighted ? firstCandidate : undefined}
        className={cn(FOCUS_RING, 'flex min-h-tap w-full items-center gap-2 rounded-card border border-line px-2 py-2 text-left', highlighted && 'bg-nicchyo-base')}
        onClick={() => {
          guide.select(entry.spot.id);
          onOpenSpot(entry.spot);
        }}
      >
        <span className="shrink-0"><SpotKindIcon kind={entry.spot.kind} transitMode={entry.spot.transitMode} size={26} /></span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-bold">{entry.spot.name}</span>
          {entry.isOpen === null && <span className="block text-xs text-nicchyo-ink/70">{t('利用時間の情報なし')}</span>}
          {entry.isOpen === false && <span className="block text-xs text-nicchyo-ink/70">{t('時間外')}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold">
          {t('詳しい場所')} <ChevronRight size={14} aria-hidden />
        </span>
      </button>
    </li>
  );

  return (
    <section
      aria-label={t('お手洗いの候補')}
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-[1650] flex max-h-[53dvh] flex-col rounded-t-sheet bg-white shadow-float ring-1 ring-line lg:bottom-3 lg:left-4 lg:right-auto lg:max-h-[53dvh] lg:w-96 lg:rounded-card"
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-nicchyo-ink/20 lg:hidden" />
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
        <h2 ref={heading} tabIndex={-1} className="text-base font-bold">
          {route ? t('近くのお手洗い') : t('日曜市周辺のお手洗い')}
        </h2>
        <Button ref={closeButtonRef} variant="ghost" size="icon" aria-label={t('お手洗いパネルを閉じる')} onClick={onClose}>
          <X size={20} aria-hidden />
        </Button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
        {guide.outsideMarket && (
          <p role="status" className="mb-2 rounded-card bg-nicchyo-base px-3 py-2 text-xs leading-relaxed">
            {t('日曜市周辺で使う徒歩案内です。現在地は会場から離れているため、周辺の施設を地図でご確認ください。')}
          </p>
        )}
        {(!guide.origin || guide.inaccurateLocation) && !guide.outsideMarket && (
          <div className="mb-2 rounded-card bg-nicchyo-base px-3 py-2">
            <p ref={locationStatus} role="status" tabIndex={-1} className="rounded-btn text-xs leading-relaxed">
              {guide.inaccurateLocation && guide.geoStatus !== 'requesting' ? t('現在地の精度が足りないため、周辺施設を表示しています。') : t(locationMessages[guide.geoStatus])}
            </p>
            {canRequest && guide.geoStatus !== 'requesting' && (
              <button type="button" onClick={() => {
                locationActionInitiated.current = true;
                locationStatus.current?.focus({ preventScroll: true });
                guide.requestLocation();
              }}
                className={cn(FOCUS_RING, 'mt-1 inline-flex min-h-tap items-center gap-1 rounded-chip px-1 text-xs font-bold underline underline-offset-4')}>
                <LocateFixed size={14} aria-hidden /> {guide.geoStatus === 'error' || guide.inaccurateLocation ? t('現在地を取得し直す') : t('現在地から探す')}
              </button>
            )}
          </div>
        )}
        {guide.origin && !guide.outsideMarket && !guide.inaccurateLocation && !route && (
          <p role="status" className="mb-2 bg-nicchyo-base px-3 py-2 text-xs leading-relaxed">
            {guide.loadingWalkNetwork ? t('徒歩ルートを確認中') : t('徒歩ルートを確認できません。お手洗いの位置を地図でご確認ください。')}
          </p>
        )}
        {route && (
          <div aria-live="polite" className="mb-2 rounded-card bg-nicchyo-base px-3 py-2">
            <p className="text-sm font-semibold">{t('現在地から徒歩 約{minutes}分（{distance}）').replace('{minutes}', String(route.walkMinutes)).replace('{distance}', t('約{meters}m').replace('{meters}', String(Math.round(route.distanceMeters / 10) * 10)))}</p>
            {direction && <p className="text-xs leading-relaxed">{t('まず {step}').replace('{step}', () => describeRouteStep(direction, locale))}</p>}
            {route.approximate && <p className="text-xs text-nicchyo-ink/70">{t('経路は目安です。現地の案内をご確認ください。')}</p>}
          </div>
        )}
        {selected ? (
          <ul className="grid gap-2">{candidate(selected, true)}</ul>
        ) : <p className="py-2 text-sm">{t('表示できるお手洗いはありません。')}</p>}
        {selected && onNavigateSpot && route && (
          <button type="button" onClick={() => onNavigateSpot(selected.spot)}
            className={cn(FOCUS_RING, 'mt-2 min-h-tap w-full rounded-btn bg-nicchyo-ink px-3 text-sm font-semibold text-white')}>
            {t('現在地を追いながら案内')}
          </button>
        )}
        {others.length > 0 && (
          <>
            <button type="button" aria-expanded={expanded} aria-controls={extraCandidatesId} onClick={() => setExpanded(!expanded)}
              className={cn(FOCUS_RING, 'mt-2 min-h-tap w-full rounded-chip border border-line px-2 text-sm font-bold')}>
              {expanded ? t('候補をたたむ') : t('ほかのお手洗いを見る')}
            </button>
            <ul id={extraCandidatesId} hidden={!expanded} className={cn(expanded && "mt-2 grid gap-2")}
              aria-label={t('ほかのお手洗い')}>
              {expanded && others.map((entry) => candidate(entry, false))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
