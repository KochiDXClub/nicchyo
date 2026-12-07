'use client';

/**
 * NearbyExplorePanel
 *
 * 「このへん、なにがある？」ボタンをタップした直後に表示するボトムシート。
 * 決定論的な内容（字幕・ジャンル内訳バー・おすすめ店グリッド）を即座に見せ、
 * "AIの一言" だけが少し遅れてフェードインする（Google の AI Overview 方式）。
 *
 * 追い質問はシート内で完結する: 回答は会話としてシート下部に流れ込む
 * （AI相談モードへは遷移しない）。
 * AIが店舗を薦めた場合は onShopsRecommended でマップのピンを光らせる。
 *
 * UI は検索パネルと同系の、画面下端に張り付くドラッグ可能シート（1段）:
 * - 開いた時点で常に展開状態（画面の約80%。全画面にはしない）
 * - ハンドルを下にスワイプ → 閉じる
 * - 地図が動いたときは親側の move リスナーで自動的に閉じる
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { ChevronRight, X } from 'lucide-react';
import { SymbolHeart } from '@/components/ui';
import { cn } from '@/lib/utils/cn';
import { motion, useDragControls } from 'framer-motion';
import {
  CONSULT_CHARACTER_BY_ID,
  type ConsultCharacter,
} from '../../consult/data/consultCharacters';
import type { ConsultTurn } from '../../consult/types/consultConversation';
import { getOrCreateConsultVisitorKey } from '../../../../lib/consultVisitorKey';
import { stripShopIdsDirective } from '@/lib/grandma/consultUtils';
import type { NearbyViewportSummary } from '../utils/viewportSummary';
import type { NearbyRecommendationReason } from '../utils/nearbyRecommendations';

import { useCategories } from "@/lib/categories/CategoryContext";
import { resolveCategory, categoryKey } from "@/lib/categories/catalog";
import { getShopCategoryColor } from "../config/shopCategories";

/** "AIの一言" がフェードインするまでの時間（考えている感の演出） */
const NOTE_REVEAL_DELAY_MS = 1400;

/** ジャンル内訳バーの色（積み上げバーと凡例で共通） */

/** 選定理由の表示ラベル（なぜこの店が出ているかを説明する。discovery は何も出さない） */
const REASON_LABELS: Partial<Record<NearbyRecommendationReason, ReactNode>> = {
  favorite: <><SymbolHeart className="mr-0.5 inline-block h-4 w-4 align-[-3px]" aria-hidden /> お気に入り</>,
  interest: '好みに合いそう',
};

/**
 * 店の1行（左に写真、右に店名・ジャンル・理由）。おすすめ一覧と、AI の返事が挙げた店の両方で使う。
 * PC もスマホと同じ1列のリストで出す（共通のUI）
 */
function NearbyShopRow({
  entry,
  color,
  onSelect,
}: {
  entry: NearbyRecommendedShop;
  color: string;
  onSelect: (shopId: number) => void;
}) {
  const reason = REASON_LABELS[entry.reason];
  return (
    <button
      type="button"
      onClick={() => onSelect(entry.shopId)}
      className="sticker flex w-full items-center gap-3 rounded-tile bg-white p-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-deep"
    >
      <span
        className="block h-24 w-28 shrink-0 overflow-hidden rounded-card border-3 bg-sun-soft"
        style={{ borderColor: color }}
      >
        {entry.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={entry.imageUrl}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
            draggable={false}
          />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[17px] font-black leading-snug text-nicchyo-ink">
          {entry.name}
        </span>
        <span className="mt-1.5 flex items-center gap-1.5 truncate text-sm font-bold text-nicchyo-ink/65">
          {/* ジャンルは写真の枠の色と同じ点で示す */}
          {entry.category && (
            <span className="flex shrink-0 items-center gap-1">
              <span aria-hidden className="h-2.5 w-2.5 rounded-chip border border-nicchyo-ink" style={{ backgroundColor: color }} />
              {entry.category}
            </span>
          )}
          {reason && <span className="truncate">{reason}</span>}
        </span>
      </span>
      <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-nicchyo-ink" />
    </button>
  );
}

/** AI の返事の下にカードで並べる店の数の上限 */
const MAX_REPLY_SHOPS = 5;

/** ジャンル絞り込みのボタン（押せる大きさの丸いチップ） */
const GENRE_CHIP_CLASS =
  'sticker inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-chip px-4 text-sm font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-deep';
const GENRE_CHIP_ON = 'bg-nicchyo-ink text-white';
const GENRE_CHIP_OFF = 'bg-white text-nicchyo-ink';

const ASK_ERROR_MESSAGE =
  'うまく聞こえんかった…通信状況を確認してからもう一度試してみてね。';

export type NearbyRecommendedShop = {
  shopId: number;
  name: string;
  category?: string;
  imageUrl?: string;
  reason: NearbyRecommendationReason;
};

type NearbyChatMessage =
  | { role: 'user'; text: string }
  | {
      role: 'assistant';
      text: string;
      speakerId?: ConsultTurn['speakerId'];
      speakerName?: string;
      isError?: boolean;
      /** この返事が挙げた店（返事の下にカードで並べる） */
      shopIds?: number[];
    };

type AskPayload = {
  reply?: string;
  errorMessage?: string;
  turns?: ConsultTurn[];
  shopIds?: number[];
};

/** シートの高さ＝画面の約80%（全画面にはしない） */
function getSheetHeight() {
  if (typeof window === 'undefined') {
    return 580;
  }
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
  return Math.round(viewportHeight * 0.8);
}

function CharacterAvatar({ character }: { character: ConsultCharacter }) {
  return (
    <div className="sticker h-11 w-11 shrink-0 overflow-hidden rounded-full bg-sun-soft">
      <Image
        src={character.image}
        alt={character.name}
        width={32}
        height={32}
        className={`h-full w-full object-cover ${character.imageScale}`}
        style={{ objectPosition: character.imagePosition }}
        draggable={false}
      />
    </div>
  );
}

function ThinkingDots() {
  return (
    <div className="flex items-center gap-1.5" aria-label="考え中">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="block h-2 w-2 rounded-full border-2 border-nicchyo-ink bg-sun"
          style={{
            animation: `dot-pulse 0.75s ease-in-out ${i * 0.18}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

export default function NearbyExplorePanel({
  summary,
  recommendations,
  areaShops = [],
  note,
  center,
  onSelectShop,
  onShopsRecommended,
  onGenreFilter,
  resolveShop,
  onClose,
}: {
  summary: NearbyViewportSummary;
  /** 行動シグナルから選んだ、範囲内のおすすめ店（最大9店） */
  recommendations: NearbyRecommendedShop[];
  /** 範囲内のすべての店（近い順）。ジャンルで絞り込んだときはこちらを並べる */
  areaShops?: NearbyRecommendedShop[];
  /** 遅れてフェードインする"AIの一言" */
  note: string;
  /** 「このへん」の中心座標。追い質問の位置コンテキストとして送る */
  center: { lat: number; lng: number };
  onSelectShop: (shopId: number) => void;
  /** AIが店舗を薦めたときにマップのピンを光らせる */
  onShopsRecommended: (shopIds: number[]) => void;
  /** ジャンルで絞り込んだ／解除したとき（地図のピンも同じ店に合わせて光らせる） */
  onGenreFilter?: (genre: string | null, shopIds: number[]) => void;
  /** 範囲の外の店を AI が挙げたときに、カードに出す情報を引く */
  resolveShop?: (shopId: number) => NearbyRecommendedShop | undefined;
  /** ハンドルを下にスワイプしたときに閉じる */
  onClose: () => void;
}) {
  const categories = useCategories();
  const genreColor = (name?: string) => { const category = resolveCategory(name, categories); return getShopCategoryColor(category ? categoryKey(category) : name); };
  const [question, setQuestion] = useState('');
  const [noteVisible, setNoteVisible] = useState(false);
  const [thread, setThread] = useState<NearbyChatMessage[]>([]);
  const [asking, setAsking] = useState(false);
  const hasShops = summary.totalCount > 0;
  // ジャンルの絞り込み（null は「おすすめ」）。範囲内の店だけを対象にするので検索欄は置かない
  const [genreFilter, setGenreFilter] = useState<string | null>(null);
  const areaShopById = useMemo(() => new Map(areaShops.map((shop) => [shop.shopId, shop])), [areaShops]);
  // ジャンルの店は集計（summary.genres）の shopIds で引く。カテゴリが空の店は集計で「その他」に
  // まとめられるので、店の category と直接比べると「その他」が空になる
  const genreShopIds = (genre: string) =>
    summary.genres.find((entry) => entry.category === genre)?.shopIds ?? [];
  const filteredShops = genreFilter
    ? genreShopIds(genreFilter).flatMap((id) => {
        const shop = areaShopById.get(id);
        return shop ? [shop] : [];
      })
    : recommendations;
  const toggleGenre = (genre: string | null) => {
    const next = genre === genreFilter ? null : genre;
    // 「おすすめ」を選んだまま押し直したときは何もしない（地図の光を消さない）
    if (next === genreFilter) return;
    setGenreFilter(next);
    onGenreFilter?.(next, next ? genreShopIds(next) : []);
  };
  const [sheetHeight] = useState(getSheetHeight);
  const dragControls = useDragControls();
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const areaLabel =
    summary.chomeLabels.length > 0
      ? `${summary.chomeLabels.join('・')}のあたり`
      : 'このあたり';
  const noteCharacter = CONSULT_CHARACTER_BY_ID.get('nichiyosan');

  useEffect(() => {
    const timer = setTimeout(() => setNoteVisible(true), NOTE_REVEAL_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  // 会話が伸びたら最下部へスクロール
  useEffect(() => {
    if (thread.length === 0) return;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [thread, asking]);

  const handleSubmit = async () => {
    const text = question.trim();
    if (!text || asking) return;

    setQuestion('');
    setAsking(true);
    const nextThread: NearbyChatMessage[] = [...thread, { role: 'user', text }];
    setThread(nextThread);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/grandma/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          location: center,
          history: nextThread
            .map((message) =>
              message.role === 'assistant'
                ? {
                    role: message.role,
                    text: message.text,
                    speakerId: message.speakerId,
                    speakerName: message.speakerName,
                  }
                : { role: message.role, text: message.text }
            )
            .slice(-6),
          visitorKey: getOrCreateConsultVisitorKey(),
          stream: false,
          // 市場全体ではなく、選んだ範囲のお店だけで答えてもらう
          areaShopIds: areaShops.map((shop) => shop.shopId),
        }),
        signal: controller.signal,
      });

      const payload = (await res.json().catch(() => null)) as AskPayload | null;
      const turns = (payload?.turns ?? []).filter(
        (turn): turn is ConsultTurn =>
          !!turn && typeof turn.text === 'string' && turn.text.trim().length > 0
      );

      if (!res.ok) {
        setThread((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: payload?.reply ?? payload?.errorMessage ?? ASK_ERROR_MESSAGE,
            isError: true,
          },
        ]);
        return;
      }

      const assistantMessages: NearbyChatMessage[] = (
        turns.length > 0
          ? turns.map((turn) => ({
              role: 'assistant' as const,
              text: stripShopIdsDirective(turn.text),
              speakerId: turn.speakerId,
              speakerName: turn.speakerName,
            }))
          : [
              {
                role: 'assistant' as const,
                text: stripShopIdsDirective(payload?.reply ?? ''),
              },
            ]
      ).filter((message) => message.text.length > 0);

      // 返事が挙げた店は、最後の吹き出しの下にカードで並べる（文中の店名だけだと探しにくい）
      const replyShopIds = payload?.shopIds ?? [];
      const lastAssistant = assistantMessages[assistantMessages.length - 1];
      if (lastAssistant?.role === 'assistant' && replyShopIds.length > 0) {
        lastAssistant.shopIds = replyShopIds;
      }
      setThread((prev) => [
        ...prev,
        ...(assistantMessages.length > 0
          ? assistantMessages
          : [{ role: 'assistant' as const, text: ASK_ERROR_MESSAGE, isError: true }]),
      ]);

      if (payload?.shopIds && payload.shopIds.length > 0) {
        onShopsRecommended(payload.shopIds);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setThread((prev) => [
        ...prev,
        { role: 'assistant', text: ASK_ERROR_MESSAGE, isError: true },
      ]);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setAsking(false);
      }
    }
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1300]">
      <motion.div
        className="pointer-events-auto relative mx-auto flex w-full max-w-xl flex-col overflow-hidden rounded-t-sheet border-x-3 border-t-3 border-nicchyo-ink bg-nicchyo-base shadow-float"
        style={{ height: sheetHeight }}
        initial={{ opacity: 0, y: 48 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', damping: 30, stiffness: 320 }}
        drag="y"
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.25 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 56 || info.velocity.y > 500) {
            onClose();
          }
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        {/* 閉じる（×）。緑の閉じるバーの代わりに、パネルの右上に置く */}
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="sticker absolute right-3 top-3 z-10 flex h-tap w-tap items-center justify-center rounded-full bg-white text-nicchyo-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-deep"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>

        {/* ドラッグハンドル */}
        <div
          className="flex shrink-0 cursor-grab justify-center pb-2 pt-3 active:cursor-grabbing"
          onPointerDown={(e) => dragControls.start(e)}
          style={{ touchAction: 'none' }}
          aria-label="下にスワイプで閉じる"
        >
          <div className="h-1.5 w-12 rounded-chip bg-nicchyo-ink" />
        </div>

        {/* 縦スクロール領域 */}
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-5 pt-1"
        >
          {/* 字幕1行 + ジャンル内訳バー */}
          <div>
            <p className="pr-14 text-lg font-black leading-tight text-nicchyo-ink">
              {hasShops ? (
                <>
                  {areaLabel}に{' '}
                  <span className="sticker ml-0.5 inline-block rounded-chip bg-sun px-2.5 py-0.5 align-[1px] text-base">{summary.totalCount}店</span>
                </>
              ) : (
                `${areaLabel}にはお店が見当たりません`
              )}
            </p>
            {hasShops && (
              <>
                <div className="sticker mt-3 flex h-3 overflow-hidden rounded-chip bg-white">
                  {summary.genres.map((genre) => (
                    <div
                      key={genre.category}
                      style={{
                        width: `${(genre.count / summary.totalCount) * 100}%`,
                        backgroundColor:
                          genreColor(genre.category),
                      }}
                    />
                  ))}
                </div>
                {/* ジャンルの内訳を兼ねた絞り込みボタン。押すとそのジャンルの店だけを下に並べ、地図でも光らせる。
                    横にはみ出す分は横スクロール（範囲の中だけの絞り込みなので検索欄は置かない） */}
                <div
                  role="group"
                  aria-label="ジャンルで絞り込む"
                  className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <button
                    type="button"
                    aria-pressed={genreFilter === null}
                    onClick={() => toggleGenre(null)}
                    className={cn(GENRE_CHIP_CLASS, genreFilter === null ? GENRE_CHIP_ON : GENRE_CHIP_OFF)}
                  >
                    おすすめ
                  </button>
                  {summary.genres.map((genre) => {
                    const active = genreFilter === genre.category;
                    return (
                      <button
                        key={genre.category}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleGenre(genre.category)}
                        className={cn(GENRE_CHIP_CLASS, active ? GENRE_CHIP_ON : GENRE_CHIP_OFF)}
                      >
                        <span
                          aria-hidden
                          className="h-2 w-2 rounded-chip"
                          style={{ backgroundColor: genreColor(genre.category) }}
                        />
                        {genre.category}
                        <span className={active ? 'text-white/70' : 'text-nicchyo-ink/40'}>{genre.count}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* AIの一言（遅れてフェードイン） */}
          <div className="flex min-h-[44px] items-start gap-3">
            {noteCharacter && <CharacterAvatar character={noteCharacter} />}
            {noteVisible ? (
              <p className="sticker animate-in fade-in slide-in-from-bottom-1 min-w-0 flex-1 rounded-tile bg-white px-4 py-3 text-sm font-bold leading-relaxed text-nicchyo-ink duration-500">
                {note}
              </p>
            ) : (
              <div className="sticker rounded-tile bg-white px-4 py-3">
                <ThinkingDots />
              </div>
            )}
          </div>

          {/* おすすめ店（理由付き）。
              スマホと PC で同じ1列のリスト（左に写真、右に店名・ジャンル・おすすめの理由） */}
          {filteredShops.length > 0 && (
            <div>
              <p className="mb-3 inline-block rounded-chip bg-leaf-soft px-3 py-1 text-sm font-black text-nicchyo-ink ring-2 ring-nicchyo-ink">
                {genreFilter ? `このへんの${genreFilter}（${filteredShops.length}店）` : 'このへんのおすすめ'}
              </p>
              <ul className="flex flex-col gap-3">
                {filteredShops.map((entry) => (
                  <li key={entry.shopId}>
                    <NearbyShopRow
                      entry={entry}
                      color={genreColor(entry.category)}
                      onSelect={onSelectShop}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 追い質問の会話（シート内で完結） */}
          {(thread.length > 0 || asking) && (
            <div className="space-y-4 border-t-3 border-dashed border-nicchyo-ink/20 pt-4">
              {thread.map((message, index) => {
                if (message.role === 'user') {
                  return (
                    <div key={index} className="flex justify-end">
                      <p className="sticker max-w-[80%] rounded-tile rounded-br-sm bg-sky px-4 py-2.5 text-sm font-bold leading-relaxed text-nicchyo-ink">
                        {message.text}
                      </p>
                    </div>
                  );
                }
                const replyShops = (message.shopIds ?? [])
                  .map((id) => areaShopById.get(id) ?? resolveShop?.(id))
                  .filter((shop): shop is NearbyRecommendedShop => !!shop)
                  .slice(0, MAX_REPLY_SHOPS);
                const character =
                  (message.speakerId
                    ? CONSULT_CHARACTER_BY_ID.get(message.speakerId)
                    : undefined) ?? noteCharacter;
                return (
                  <div key={index}>
                    <div className="flex items-start gap-2.5">
                      {character && <CharacterAvatar character={character} />}
                      <div className="min-w-0 max-w-[80%]">
                        <p
                          className={`sticker rounded-tile rounded-tl-sm px-4 py-2.5 text-sm font-bold leading-relaxed ${
                            message.isError
                              ? 'bg-tomato-soft text-nicchyo-ink'
                              : 'bg-white text-nicchyo-ink'
                          }`}
                        >
                          {message.text}
                        </p>
                        {(message.speakerName || character) && (
                          <p className="mt-1.5 pl-1 text-xs font-black tracking-[0.08em] text-nicchyo-ink/65">
                            {message.speakerName ?? character?.name}
                          </p>
                        )}
                      </div>
                    </div>
                    {replyShops.length > 0 && (
                      <ul className="mt-3 flex flex-col gap-3" aria-label="この返事で紹介したお店">
                        {replyShops.map((shop) => (
                          <li key={shop.shopId}>
                            <NearbyShopRow
                              entry={shop}
                              color={genreColor(shop.category)}
                              onSelect={onSelectShop}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
              {asking && (
                <div className="flex items-start gap-2.5">
                  {noteCharacter && <CharacterAvatar character={noteCharacter} />}
                  <div className="sticker rounded-tile rounded-tl-sm bg-white px-4 py-3">
                    <ThinkingDots />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 追い質問バー（下部固定） */}
        <div className="shrink-0 border-t-3 border-nicchyo-ink bg-white px-4 py-3">
          <div className="sticker flex items-center gap-2 rounded-chip bg-nicchyo-base py-1 pl-4 pr-1.5 focus-within:bg-white">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="このへんのことをAIに聞く…"
              className="min-w-0 flex-1 bg-transparent py-2 text-base font-bold text-nicchyo-ink outline-none placeholder:font-medium placeholder:text-nicchyo-ink/40 lg:text-sm"
            />
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!question.trim() || asking}
              aria-label="AIに聞く"
              className="sticker inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-leaf text-lg font-black text-nicchyo-ink transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-deep disabled:opacity-40 disabled:shadow-none"
            >
              ↑
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
