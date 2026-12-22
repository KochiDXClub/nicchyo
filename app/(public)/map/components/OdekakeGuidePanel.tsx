'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, LocateFixed } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import type { MapSpot } from '@/lib/spots';
import { GUIDE_KIND_OPTIONS, type OdekakeGuide } from '../hooks/useOdekakeGuide';
import SpotKindIcon from './SpotKindIcon';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

const locationMessages: Record<OdekakeGuide['geoStatus'], string> = {
  checking: '位置情報を確認中',
  prompt: '近くの施設を探すには、現在地を使ってください。',
  requesting: '現在地を取得中',
  denied: '位置情報が許可されていません。ブラウザや端末の設定で許可してください。',
  error: '位置情報を取得できませんでした。',
  unsupported: 'この端末では位置情報を使えません。',
  granted: '',
};

export default function OdekakeGuidePanel({ guide, hidden, onOpenSpot, onNavigateSpot }: {
  guide: OdekakeGuide;
  hidden?: boolean;
  onOpenSpot: (spot: MapSpot) => void;
  onNavigateSpot?: (spot: MapSpot) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const firstCandidate = useRef<HTMLButtonElement>(null);
  const wasHidden = useRef(false);
  const kind = guide.kinds[0];
  const label = GUIDE_KIND_OPTIONS.find((option) => option.kind === kind)?.label ?? '施設';
  const selected = guide.selected ?? guide.nearest;
  const others = guide.ranked.filter((entry) => entry.spot.id !== selected?.spot.id);
  const canRequest = ['prompt', 'error'].includes(guide.geoStatus);
  const locationStatus = useRef<HTMLParagraphElement>(null);
  const locationActionInitiated = useRef(false);
  const selectedKind = useRef<HTMLButtonElement>(null);
  const extraCandidatesId = useId();

  useEffect(() => {
    if (!locationActionInitiated.current || !guide.origin) return;
    locationActionInitiated.current = false;
    if (document.activeElement === document.body) {
      (firstCandidate.current ?? selectedKind.current)?.focus({ preventScroll: true });
    }
  }, [guide.origin]);

  useEffect(() => setExpanded(false), [kind]);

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
          {entry.route && !guide.outsideMarket && (
            <span className="block text-xs text-nicchyo-ink/70">現在地から徒歩 約{entry.route.walkMinutes}分</span>
          )}
          {entry.isOpen === false && <span className="block text-xs text-nicchyo-ink/70">時間外</span>}
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold">
          場所を見る <ChevronRight size={14} aria-hidden />
        </span>
      </button>
    </li>
  );

  return (
    <section
      aria-label="トイレ・休憩の候補"
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-[1650] flex max-h-[53dvh] flex-col rounded-t-sheet bg-white shadow-float ring-1 ring-line lg:bottom-3 lg:left-4 lg:right-auto lg:max-h-[53dvh] lg:w-96 lg:rounded-card"
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-nicchyo-ink/20 lg:hidden" />
      <div role="group" aria-label="施設の種類" className="flex shrink-0 flex-wrap gap-1 px-3 py-2">
        {GUIDE_KIND_OPTIONS.map((option) => (
          <button
            key={option.kind}
            ref={kind === option.kind ? selectedKind : undefined}
            type="button"
            aria-pressed={kind === option.kind}
            className={cn(FOCUS_RING, 'flex min-h-tap items-center gap-1 rounded-chip border border-line px-2 text-xs font-bold sm:text-sm',
              kind === option.kind ? 'bg-nicchyo-ink text-white' : 'bg-white text-nicchyo-ink')}
            onClick={() => guide.selectKind(option.kind)}
          >
            <SpotKindIcon kind={option.kind} size={17} />{option.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
        {guide.outsideMarket && (
          <p role="status" className="mb-2 rounded-card bg-nicchyo-base px-3 py-2 text-xs leading-relaxed">
            日曜市周辺で使う徒歩案内です。現在地は会場から離れているため、周辺の施設を地図でご確認ください。
          </p>
        )}
        {!guide.origin && (
          <div className="mb-2 rounded-card bg-nicchyo-base px-3 py-2">
            <p ref={locationStatus} role="status" tabIndex={-1} className="rounded-btn text-xs leading-relaxed">
              {locationMessages[guide.geoStatus]}
            </p>
            {canRequest && (
              <button type="button" onClick={() => {
                locationActionInitiated.current = true;
                locationStatus.current?.focus({ preventScroll: true });
                guide.requestLocation();
              }}
                className={cn(FOCUS_RING, 'mt-1 inline-flex min-h-tap items-center gap-1 rounded-chip px-1 text-xs font-bold underline underline-offset-4')}>
                <LocateFixed size={14} aria-hidden /> {guide.geoStatus === 'error' ? '現在地を取得し直す' : '現在地を使う'}
              </button>
            )}
          </div>
        )}
        <h2 className="mb-2 text-sm font-bold">{guide.origin && !guide.outsideMarket ? '近くの' : '日曜市周辺の'}{label}</h2>
        {selected ? (
          <ul className="grid gap-2">{candidate(selected, true)}</ul>
        ) : <p className="py-2 text-sm">該当する施設はありません。</p>}
        {selected && onNavigateSpot && !guide.outsideMarket && (guide.origin || canRequest) && (
          <button type="button" onClick={() => onNavigateSpot(selected.spot)}
            className={cn(FOCUS_RING, 'mt-2 min-h-tap w-full rounded-btn bg-nicchyo-ink px-3 text-sm font-semibold text-white')}>
            ここへ案内
          </button>
        )}
        {others.length > 0 && (
          <>
            <button type="button" aria-expanded={expanded} aria-controls={extraCandidatesId} onClick={() => setExpanded(!expanded)}
              className={cn(FOCUS_RING, 'mt-2 min-h-tap w-full rounded-chip border border-line px-2 text-sm font-bold')}>
              {expanded ? '候補をたたむ' : `ほかの${label}を見る`}
            </button>
            <ul id={extraCandidatesId} hidden={!expanded} className={cn(expanded && "mt-2 grid gap-2")}
              aria-label={`ほかの${label}`}>
              {expanded && others.map((entry) => candidate(entry, false))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
