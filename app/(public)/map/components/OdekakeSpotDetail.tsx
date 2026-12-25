'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ExternalLink, Navigation, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { useT } from '@/lib/i18n/LocaleContext';
import { getSpotKindMeta, type MapSpot } from '@/lib/spots';

export type OdekakeDetailOptions = {
  canStart: boolean;
  hasOrigin?: boolean;
  onExit?: () => void;
  outsideMarket: boolean;
  onRequestLocation?: () => void;
  locationRequestLabel: string;
};

type Props = {
  spot: MapSpot;
  venueNote: string;
  icon: ReactNode;
  guideDetail: OdekakeDetailOptions;
  onClose: () => void;
  onNavigate?: () => void;
};

export default function OdekakeSpotDetail({ spot, venueNote, icon, guideDetail, onClose, onNavigate }: Props) {
  const t = useT();
  const canNavigate = Boolean(onNavigate);
  const backRef = useRef<HTMLButtonElement>(null);
  const landmarkRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    backRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  const indoorRestroom = spot.kind === 'restroom' && spot.tags?.includes('屋内');
  const photoLabel = spot.photoLandmark?.label ?? t('{name}の写真').replace('{name}', () => spot.name);
  const navigationAction = canNavigate && (
    <button type="button" disabled={!guideDetail.canStart} onClick={onNavigate}
      className="mt-3 flex min-h-tap w-full items-center justify-center gap-1.5 rounded-chip px-4 text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-50"
      style={{ backgroundColor: spot.accentColor }}>
      <Navigation size={15} aria-hidden /> {t('ここへ案内')}
    </button>
  );
  return (
    <motion.section
      initial={{ y: 16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 16, opacity: 0 }}
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-[1650] flex max-h-[58dvh] flex-col rounded-t-sheet bg-white shadow-float ring-1 ring-line lg:bottom-3 lg:left-4 lg:right-auto lg:max-h-[58dvh] lg:w-96 lg:rounded-card"
      role="dialog"
      aria-label={spot.name}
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
      <div className="flex shrink-0 items-center justify-between px-3">
        <button ref={backRef} type="button" onClick={onClose}
          className="min-h-tap rounded-chip px-2 text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
          ‹ {t('{kind}一覧に戻る').replace('{kind}', t(getSpotKindMeta(spot.kind).label))}
        </button>
        {guideDetail.onExit && (
          <Button type="button" variant="ghost" size="icon" aria-label={t('案内パネルを閉じる')} onClick={guideDetail.onExit}>
            <X size={20} aria-hidden />
          </Button>
        )}
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="min-w-0 break-words text-base font-bold">{spot.name}</h2>
        </div>
        <div className="mt-2 grid gap-1 text-xs text-nicchyo-ink/75">
          {indoorRestroom && <p className="font-semibold">{t('館内のお手洗い')}</p>}
          <p>{venueNote}</p>
          {spot.verified === false && <p>{t('ピンはおおよその位置です。現地の案内表示をご確認ください。')}</p>}
        </div>
        {spot.kind !== 'restroom' && navigationAction}
        {(!guideDetail.canStart || guideDetail.outsideMarket) && (
          <p className="mt-1 text-xs text-nicchyo-ink/70">{guideDetail.outsideMarket ? t('日曜市周辺での利用を想定した徒歩案内です。') : guideDetail.hasOrigin ? t('この施設への徒歩ルートを確認できません。') : t('案内には現在地が必要です。')}</p>
        )}
        {guideDetail.onRequestLocation && (
          <button type="button" onClick={guideDetail.onRequestLocation} className="min-h-tap text-xs font-bold underline underline-offset-4">
            {guideDetail.locationRequestLabel}
          </button>
        )}
        {spot.photoUrl && (
          <>
            <button type="button" onClick={() => { landmarkRef.current?.focus({ preventScroll: true }); landmarkRef.current?.scrollIntoView({ block: 'nearest' }); }}
              className="min-h-tap w-full text-center text-xs font-bold underline underline-offset-4">
              {spot.photoLandmark ? t('建物の目印を見る') : t('目印の写真を見る')} ↓
            </button>
            <figure ref={landmarkRef} tabIndex={-1} className="mt-2 overflow-hidden rounded-card border border-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={spot.photoUrl} alt={photoLabel} className="aspect-video w-full object-cover" loading="lazy" draggable={false} />
              <figcaption className="space-y-1 px-2 py-2 text-xs text-nicchyo-ink/70">
                <p>{photoLabel}{spot.photoLandmark?.note && `（${spot.photoLandmark.note}）`}</p>
                {spot.photoCredit && <p>{spot.photoCredit}</p>}
              </figcaption>
            </figure>
          </>
        )}
        {spot.kind !== 'restroom' && spot.description && <p className="mt-3 text-sm">{spot.description}</p>}
        {spot.kind !== 'restroom' && spot.notes && <p className="mt-2 text-xs">{spot.notes}</p>}
        {(spot.lines?.length || spot.tags?.length) ? (
          <ul className="mt-2 flex flex-wrap gap-1 text-xs">
            {[...new Set([...(spot.lines ?? []), ...(spot.tags ?? [])])].filter((tag) => !indoorRestroom || tag !== '屋内').map((tag) => (
              <li key={tag} className="rounded-chip border border-line px-2 py-1">{tag}</li>
            ))}
          </ul>
        ) : null}
        {spot.externalUrl && (
          <a href={spot.externalUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-tap items-center gap-1 text-xs underline">
            <ExternalLink size={14} aria-hidden /> {spot.kind === 'transit' ? t('時刻表を見る') : t('公式サイト')}
          </a>
        )}
        {spot.kind === 'restroom' && navigationAction}
      </div>
    </motion.section>
  );}
