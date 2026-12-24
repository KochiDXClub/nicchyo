'use client';

/**
 * GuideNavigationBar
 *
 * 「案内中」の画面上部カード。目的地・残り時間・いまの指示・次の指示を出す。
 * 下辺の細いバーが進み具合（出発時の距離に対する残り）を示し、
 * 目的地の近くで「着きました」に変わる。
 *
 * 目的地に写真があれば見出しの横に小さく出す。「くわしく」を押したときは、
 * 下に別のカードを重ねず、このカード自体が下へ伸びて中身を見せる。
 * 案内中に画面の物が増えると、どれを見ればよいのか分からなくなるため。
 */

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, MapPin, Navigation, X as XIcon } from 'lucide-react';
import type { RankedSpot } from '@/lib/guide';
import { formatDistance } from '@/lib/facilities/nearest';
import { useLocale, useT } from '@/lib/i18n/LocaleContext';
import { describeRouteStep } from '@/lib/guide/routeText';
import { cn } from '@/lib/utils/cn';

type GuideNavigationBarProps = {
  target: RankedSpot;
  originLabel: string;
  arrived: boolean;
  /** 0〜1。出発時の距離に対してどれだけ歩いたか */
  progress: number;
  pauseReason?: string | null;
  onStop: () => void;
  /** 外枠に足すクラス（地図をパンしているあいだ隠す、など） */
  className?: string;
  placement?: 'overlay' | 'stacked';
};

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2';

export default function GuideNavigationBar({ target, originLabel, arrived, progress, pauseReason, onStop, className, placement = 'overlay' }: GuideNavigationBarProps) {
  const t = useT();
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const spot = target.spot;
  const route = target.route;
  // 先頭の「出発」は飛ばし、実際に歩く指示から見せる
  const walkSteps = (route?.steps ?? []).filter((step) => step.kind !== 'depart');
  const current = walkSteps[0];
  const next = walkSteps[1];
  const accent = target.spot.accentColor;
  const percent = Math.round(Math.min(1, Math.max(0, arrived ? 1 : progress)) * 100);

  return (
    <div
      // lg 以上は右上にナビのツールバーが浮かぶので、その下に潜らないよう左上の幅いっぱいにはしない
      className={cn(
        'overflow-hidden rounded-card bg-white shadow-[0_8px_24px_rgba(58,58,58,0.18)] ring-1 ring-black/5',
        placement === 'overlay' && 'absolute left-3 right-3 top-3 z-[1001] lg:left-4 lg:right-auto lg:top-4 lg:w-[22rem]',
        className
      )}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 px-4 pt-3">
        {/* 写真があれば見出しの先頭に置き、無ければ従来どおり矢印のしるし */}
        {spot.photoUrl ? (
          <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-slate-100" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={spot.photoUrl} alt="" className="h-full w-full object-cover" loading="lazy" draggable={false} />
          </span>
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: accent }} aria-hidden>
            <Navigation size={16} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs leading-none text-slate-500">{pauseReason ? t('案内を一時停止中') : arrived ? t('到着') : t('{origin}から').replace('{origin}', () => t(originLabel))}</p>
          <p className="mt-1 truncate text-sm font-black leading-tight tracking-tight text-nicchyo-ink">{spot.name}</p>
        </div>
        {route && !arrived && (
          <div className="shrink-0 text-right tabular-nums">
            <p className="text-[22px] font-black leading-none text-nicchyo-ink">
              {route.walkMinutes}
              <span className="ml-0.5 text-xs font-bold">{t('分')}</span>
            </p>
            <p className="mt-1 text-xs leading-none text-slate-500">{t('あと{distance}').replace('{distance}', formatDistance(route.distanceMeters, locale))}</p>
          </div>
        )}
        <button
          type="button"
          onClick={onStop}
          aria-label={t('案内をやめる')}
          className={`${FOCUS_RING} ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 active:bg-slate-200`}
        >
          <XIcon size={16} />
        </button>
      </div>

      <div className="px-4 pb-3 pt-2.5">
        {pauseReason ? (
          <p className="text-sm leading-relaxed text-nicchyo-ink">{t(pauseReason)}</p>
        ) : arrived ? (
          <p className="text-sm font-bold text-nicchyo-ink">{t('{name}に着きました').replace('{name}', () => target.spot.name)}</p>
        ) : current ? (
          <>
            <p className="text-sm font-bold leading-snug text-nicchyo-ink">{describeRouteStep(current, locale)}</p>
            {next && <p className="mt-1 text-xs leading-snug text-slate-500">{t('つぎに {step}').replace('{step}', () => describeRouteStep(next, locale))}</p>}
          </>
        ) : null}
        <div className="mt-2.5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className={`${FOCUS_RING} flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 active:bg-slate-200`}
          >
            {t('スポットをくわしく')}
            <ChevronDown
              size={13}
              className={`transition-transform duration-200 motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
          {!pauseReason && !arrived && <span className="text-xs tabular-nums text-slate-400">{percent}%</span>}
        </div>

        {/* くわしく：下に別のカードを重ねず、このカードが伸びて中を見せる */}
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
              // カード全体が aria-live の領域なので、開いた説明文をまるごと読み上げないようにする
              aria-live="off"
            >
              <div className="mt-2.5 border-t border-slate-100 pt-2.5">
                {spot.photoUrl && (
                  <figure className="mb-2.5 overflow-hidden rounded-xl bg-slate-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={spot.photoUrl}
                      alt={t('{name}の写真').replace('{name}', () => spot.name)}
                      className="aspect-[16/9] w-full object-cover"
                      loading="lazy"
                      draggable={false}
                    />
                    {spot.photoCredit && (
                      <figcaption className="px-2 py-1 text-xs leading-tight text-slate-400">{spot.photoCredit}</figcaption>
                    )}
                  </figure>
                )}
                {spot.description && (
                  <p className="text-xs leading-relaxed text-slate-700">{spot.description}</p>
                )}
                {spot.lines && spot.lines.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {spot.lines.map((line) => (
                      <span
                        key={line}
                        className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
                        style={{ backgroundColor: accent }}
                      >
                        {line}
                      </span>
                    ))}
                  </div>
                )}
                {spot.tags && spot.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {spot.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                        style={{ borderColor: `${accent}66`, color: accent }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                {spot.notes && <p className="mt-2 text-xs leading-relaxed text-slate-500">{spot.notes}</p>}
                {/*
                  位置が実測で確認できていないスポットは、その場で探し回らせないよう先に断る。
                  列が無い環境では undefined になるので、明示的に false のときだけ出す
                */}
                {spot.verified === false && (
                  <p className="mt-2 flex items-start gap-1 text-xs leading-relaxed text-slate-400">
                    <MapPin size={12} className="mt-0.5 shrink-0" aria-hidden />
                    {t('場所はおおよその位置です。現地の案内表示もあわせてご確認ください。')}
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 進み具合 */}
      {!pauseReason && <div className="h-1 w-full bg-slate-100" aria-hidden>
        <div className="h-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${percent}%`, backgroundColor: accent }} />
      </div>}
    </div>
  );
}
