'use client';

/**
 * SpotCard
 *
 * 電停・駅・建物などのランドマークや、お手洗い・休けい場所をタップしたときに
 * 開く共通のカード。店舗のバナー（ShopDetailBanner）と同じく、スマホは画面下端に
 * 出るボトムシート、PC は店舗バナーと同じ中央のダイアログ（左に写真、右に本文）で出す。
 * 店舗以外のスポットはすべてこの1枚で扱う。
 *
 *   - 見出し: アイコン + 種別ラベル + 名前
 *   - 実景写真（あれば）
 *   - 説明・乗り入れ路線・タグ・補足
 *   - 現在地からの道のり（会場内で現在地が取れているときだけ）
 *   - 「ここへ案内」＝おでかけサポートの案内を始める
 *   - 時刻表などの外部リンク（あれば）
 *
 * 開いたときにスポットがシートの陰に隠れないよう、画面の下側にあるときだけ
 * 少しだけ地図をずらす。
 */

import { useEffect, useMemo, useRef, type MouseEvent as ReactMouseEvent, type TouchEvent as ReactTouchEvent } from 'react';
import { motion } from 'framer-motion';
import { ExternalLink, MapPin, Navigation, X as XIcon } from 'lucide-react';
import type { MapSpot } from '@/lib/spots';
import { getSpotKindMeta } from '@/lib/spots';
import { LG_MEDIA_QUERY, useMediaQuery } from '@/lib/hooks/useMediaQuery';
import {
  DETOUR_RATIO,
  distanceInMeters,
  estimateWalkMinutes,
  formatDistance,
  type LatLng,
} from '@/lib/facilities/nearest';
import type { MapCamera } from '../types/mapCamera';
import { getNearestPointOnRoad } from '../config/roadConfig';

type SpotCardProps = {
  spot: MapSpot;
  map: MapCamera | null;
  /** 会場内で取れている現在地。無ければ道のりは出さない */
  origin?: LatLng | null;
  onClose: () => void;
  guideDetail?: { canStart: boolean; outsideMarket: boolean; onRequestLocation?: () => void };
  /** 「ここへ案内」。おでかけサポートの案内中モードに入る */
  onNavigate?: (spot: MapSpot) => void;
};

/** 通りからこの距離以内なら「日曜市の通り沿い」と表現する */
const ON_ROAD_METERS = 40;
/** スポットがこの割合より下にあるとき、シートに隠れるので地図をずらす */
const VISIBLE_RATIO = 0.5;
/** ずらした後にスポットを置く高さ（コンテナ上端からの割合） */
const TARGET_RATIO = 0.3;

function SpotIcon({ spot, sizeClass }: { spot: MapSpot; sizeClass: string }) {
  if (spot.iconUrl) {
    return (
      <div className={`flex shrink-0 items-center justify-center ${sizeClass}`} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={spot.iconUrl} alt="" className="h-full w-full object-contain drop-shadow-sm" draggable={false} />
      </div>
    );
  }
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl ${sizeClass}`}
      style={{ backgroundColor: `${spot.accentColor}1a` }}
      aria-hidden
    >
      {spot.emoji}
    </div>
  );
}

export default function SpotCard({ spot, map, origin, onClose, onNavigate, guideDetail }: SpotCardProps) {
  const meta = getSpotKindMeta(spot.kind, spot.transitMode);
  // 店舗は店舗バナー側で案内するので、ここでは出さない。
  // おでかけサポートを隠しているときは onNavigate が渡ってこない
  const canNavigate = !!onNavigate && spot.kind !== 'shop';
  // PC（lg 以上）は店舗バナーと同じダイアログ。レイアウトは CSS の切り替えだけでなく
  // 中身の並びも変えるので、JS 側で判定する
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);

  const walk = useMemo(() => {
    if (!origin) return null;
    const meters = distanceInMeters(origin, spot) * DETOUR_RATIO;
    return { meters, minutes: estimateWalkMinutes(meters) };
  }, [origin, spot]);

  // 会場（追手筋）を基準にした一言。現在地が無くても「会場からどれくらいか」は伝えられる
  const venueNote = useMemo(() => {
    const onRoad = getNearestPointOnRoad(spot.lat, spot.lng);
    const meters = distanceInMeters(spot, onRoad);
    if (meters <= ON_ROAD_METERS) return '日曜市の通り沿い';
    const walkMeters = meters * DETOUR_RATIO;
    return `日曜市の通りまで徒歩約${estimateWalkMinutes(walkMeters)}分（${formatDistance(walkMeters)}）`;
  }, [spot]);

  // シートに隠れる位置にあるスポットだけ、見える高さまで地図を寄せる
  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();
    const height = container.clientHeight;
    if (!height) return;
    const point = map.latLngToContainerPoint([spot.lat, spot.lng]);
    if (point.y <= height * VISIBLE_RATIO) return;
    const center = map.latLngToContainerPoint([map.getCenter().lat, map.getCenter().lng]);
    const shifted = map.containerPointToLatLng({ x: center.x, y: center.y + (point.y - height * TARGET_RATIO) });
    map.setView([shifted.lat, shifted.lng], undefined, { animate: true, duration: 0.4 });
    // スポットが変わったときだけ動かす（map の再取得では動かさない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot.id]);

  const backRef = useRef<HTMLButtonElement>(null);
  const landmarkRef = useRef<HTMLElement>(null);
  const isGuideDetail = Boolean(guideDetail);
  useEffect(() => {
    if (!isGuideDetail) return;
    const opener = document.activeElement;
    backRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [isGuideDetail]);

  if (guideDetail) {
    const indoorRestroom = spot.kind === 'restroom' && spot.tags?.includes('屋内');
    const hiromeEntrance = spot.landmarkKey === 'restroom-hirome' && spot.photoUrl?.includes('/Hirome_Market_Entrance.jpg');
    const photoLabel = hiromeEntrance ? 'ひろめ市場の建物入口' : `${spot.name}の写真`;
    return (
      <motion.section
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 16, opacity: 0 }}
        className="pointer-events-auto absolute inset-x-0 bottom-0 z-[1650] flex max-h-[58dvh] flex-col rounded-t-sheet bg-white shadow-float ring-1 ring-line lg:bottom-auto lg:left-4 lg:right-auto lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:w-96 lg:rounded-card"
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
        <button ref={backRef} type="button" onClick={onClose}
          className="mx-3 min-h-tap self-start rounded-chip px-2 text-sm font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-amber-400">
          ‹ {getSpotKindMeta(spot.kind).label}一覧に戻る
        </button>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
          <div className="flex items-center gap-2">
            <SpotIcon spot={spot} sizeClass="h-9 w-9" />
            <h2 className="min-w-0 break-words text-base font-bold">{spot.name}</h2>
          </div>
          <div className="mt-2 grid gap-1 text-xs text-nicchyo-ink/75">
            {indoorRestroom && <p className="font-semibold">館内のお手洗い</p>}
            <p>{venueNote}</p>
            {spot.verified === false && <p>ピンはおおよその位置です。現地の案内表示をご確認ください。</p>}
          </div>
          {canNavigate && (
            <button type="button" disabled={!guideDetail.canStart} onClick={() => onNavigate?.(spot)}
              className="mt-3 flex min-h-tap w-full items-center justify-center gap-1.5 rounded-chip px-4 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-50"
              style={{ backgroundColor: spot.accentColor }}>
              <Navigation size={15} aria-hidden /> ここへ案内
            </button>
          )}
          {(!guideDetail.canStart || guideDetail.outsideMarket) && (
            <p className="mt-1 text-xs text-nicchyo-ink/70">{guideDetail.outsideMarket ? '日曜市周辺での利用を想定した徒歩案内です。' : '案内には現在地が必要です。'}</p>
          )}
          {guideDetail.onRequestLocation && (
            <button type="button" onClick={guideDetail.onRequestLocation} className="min-h-tap text-xs font-bold underline underline-offset-4">
              現在地を取得し直す
            </button>
          )}
          {spot.photoUrl && (
            <>
              <button type="button" onClick={() => { landmarkRef.current?.focus({ preventScroll: true }); landmarkRef.current?.scrollIntoView({ block: 'nearest' }); }}
                className="min-h-tap w-full text-center text-xs font-bold underline underline-offset-4">
                {hiromeEntrance ? '建物の目印を見る' : '目印の写真を見る'} ↓
              </button>
              <figure ref={landmarkRef} tabIndex={-1} className="mt-2 overflow-hidden rounded-card border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={spot.photoUrl} alt={photoLabel} className="aspect-video w-full object-cover" loading="lazy" draggable={false} />
                <figcaption className="space-y-1 px-2 py-2 text-xs text-nicchyo-ink/70">
                  <p>{photoLabel}{hiromeEntrance && '（お手洗いの入口ではありません）'}</p>
                  {spot.photoCredit && <p>{spot.photoCredit}</p>}
                </figcaption>
              </figure>
            </>
          )}
          {spot.description && <p className="mt-3 text-sm">{spot.description}</p>}
          {spot.notes && <p className="mt-2 text-xs">{spot.notes}</p>}
          {(spot.lines?.length || spot.tags?.length) ? (
            <ul className="mt-2 flex flex-wrap gap-1 text-xs">
              {[...new Set([...(spot.lines ?? []), ...(spot.tags ?? [])])].filter((tag) => !indoorRestroom || tag !== '屋内').map((tag) => (
                <li key={tag} className="rounded-chip border border-line px-2 py-1">{tag}</li>
              ))}
            </ul>
          ) : null}
          {spot.externalUrl && (
            <a href={spot.externalUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-tap items-center gap-1 text-xs underline">
              <ExternalLink size={14} aria-hidden /> {spot.kind === 'transit' ? '時刻表を見る' : '公式サイト'}
            </a>
          )}
        </div>
      </motion.section>
    );
  }

  // 見出し（アイコン・種別・名前・閉じる）
  const header = (
    <div className={`flex items-start gap-3 pb-3 ${isDesktop ? 'px-6 pt-6' : 'px-5 pt-1'}`}>
      <SpotIcon spot={spot} sizeClass="h-11 w-11 text-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold leading-none" style={{ color: spot.accentColor }}>
          {meta.label}
        </p>
        <h3 className="mt-1 text-[17px] font-bold leading-tight text-slate-900">{spot.name}</h3>
        {walk && (
          <p className="mt-1 text-xs font-medium text-slate-500">
            現在地から徒歩{walk.minutes}分・{formatDistance(walk.meters)}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="閉じる"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors active:bg-slate-200"
      >
        <XIcon size={16} />
      </button>
    </div>
  );

  // 写真。スマホは 16:9 の帯、PC は店舗バナーと同じく左の列いっぱいに置く（縦横比は枠に合わせる）
  const photo = spot.photoUrl
    ? isDesktop
      ? (
        <figure className="relative h-full w-full overflow-hidden bg-nicchyo-ink/[0.06]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={spot.photoUrl}
            alt={`${spot.name}の写真`}
            className="h-full w-full object-cover object-center"
            loading="lazy"
            draggable={false}
          />
          {spot.photoCredit && (
            <figcaption className="absolute bottom-0 left-0 right-0 bg-black/40 px-2.5 py-1 text-xs leading-tight text-white">
              {spot.photoCredit}
            </figcaption>
          )}
        </figure>
      )
      : (
        <figure className="mb-3 overflow-hidden rounded-2xl bg-slate-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={spot.photoUrl}
            alt={`${spot.name}の写真`}
            className="aspect-[16/9] w-full object-cover"
            loading="lazy"
            draggable={false}
          />
          {spot.photoCredit && (
            <figcaption className="px-2.5 py-1 text-xs leading-tight text-slate-400">{spot.photoCredit}</figcaption>
          )}
        </figure>
      )
    : null;

  // 本文（説明・路線・タグ・行動ボタン）。PC とスマホで同じ中身を同じ順に出す
  const body = (
    <>
      {spot.description && (
        <p className="text-sm leading-relaxed text-slate-700">{spot.description}</p>
      )}

      <p className="mt-2 flex items-center gap-1 text-xs font-medium text-slate-500">
        <MapPin size={13} className="shrink-0" aria-hidden />
        {venueNote}
      </p>

      {/*
        座標が実測で確認できていないスポット（管理画面の「位置を確認済み」が未チェック）は、
        その場で探し回らせないよう先に断っておく。列が無い環境では undefined になるので、
        明示的に false のときだけ出す。
      */}
      {spot.verified === false && (
        <p className="mt-1 pl-[17px] text-xs leading-relaxed text-slate-400">
          場所はおおよその位置です。現地の案内表示もあわせてご確認ください。
        </p>
      )}

      {spot.lines && spot.lines.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {spot.lines.map((line) => (
            <span
              key={line}
              className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
              style={{ backgroundColor: spot.accentColor }}
            >
              {line}
            </span>
          ))}
        </div>
      )}

      {spot.tags && spot.tags.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {spot.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
              style={{ borderColor: `${spot.accentColor}66`, color: spot.accentColor }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {spot.notes && (
        <p className="mt-2.5 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
          {spot.notes}
        </p>
      )}

      {/* 行動ボタン。「ここへ案内」も外部リンクも無いときは、行ごと出さない（空の余白が残るため） */}
      {(canNavigate || spot.externalUrl) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {canNavigate && (
            <button
              type="button"
              onClick={() => onNavigate?.(spot)}
              className="flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white shadow-sm transition-transform active:scale-[0.97]"
              style={{ backgroundColor: spot.accentColor }}
            >
              <Navigation size={15} />
              ここへ案内
            </button>
          )}
          {spot.externalUrl && (
            <a
              href={spot.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors active:bg-slate-200"
            >
              <ExternalLink size={15} />
              {spot.kind === 'transit' ? '時刻表を見る' : '公式サイト'}
            </a>
          )}
        </div>
      )}
    </>
  );

  const stopPropagation = {
    onTouchStart: (e: ReactTouchEvent) => e.stopPropagation(),
    onMouseDown: (e: ReactMouseEvent) => e.stopPropagation(),
    onClick: (e: ReactMouseEvent) => e.stopPropagation(),
  };

  if (isDesktop) {
    // 店舗バナーの PC ダイアログと同じ形：中央に浮かせ、高さは画面の 88vh まで、左に写真・右に本文
    const hasPhoto = !!photo;
    return (
      <motion.div
        key={spot.id}
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 16, opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className={`pointer-events-auto absolute inset-0 z-[1650] m-auto flex max-h-[min(88vh,calc(100%-2rem))] flex-row overflow-hidden rounded-sheet bg-white shadow-[0_32px_80px_-24px_rgba(58,58,58,0.55)] ring-1 ring-nicchyo-ink/[0.08] ${
          hasPhoto
            ? 'h-[min(88vh,calc(100%-2rem))] w-[min(1040px,calc(100%-3rem))]'
            : 'h-auto w-[min(560px,calc(100%-3rem))]'
        }`}
        role="dialog"
        aria-label={spot.name}
        {...stopPropagation}
      >
        {hasPhoto && <div className="relative h-full w-1/2 shrink-0">{photo}</div>}
        <div className="flex min-w-0 flex-1 flex-col">
          {header}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-8">{body}</div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      key={spot.id}
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 40, opacity: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-auto absolute bottom-0 left-0 right-0 z-[1650] flex max-h-[58vh] flex-col rounded-t-[1.75rem] bg-white shadow-2xl"
      role="dialog"
      aria-label={spot.name}
      {...stopPropagation}
    >
      <div className="flex justify-center pb-1 pt-3">
        <div className="h-1 w-10 rounded-full bg-slate-300" />
      </div>

      {header}

      {/* 本文（縦スクロール可能） */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
        {photo}
        {body}
      </div>
    </motion.div>
  );
}
