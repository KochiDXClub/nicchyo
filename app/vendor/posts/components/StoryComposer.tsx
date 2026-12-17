"use client";

import { type FormEvent } from "react";
import Image from "next/image";
import { AlertCircle, Loader2, Send, X } from "lucide-react";
import { Button } from "@/components/ui";
import type { StoryOccurrence } from "@/lib/story/occurrences";

import PostOccurrenceSelect from "./PostOccurrenceSelect";

export const MAX_TEXT = 300;

type Props = {
  imageUrl: string;
  shopName: string;
  shopImageUrl: string | null;
  text: string;
  onTextChange: (text: string) => void;
  occurrence?: StoryOccurrence;
  onOccurrenceChange: (value?: StoryOccurrence) => void;
  archiveOptedIn: boolean;
  onArchiveOptedInChange: (value: boolean) => void;
  submitting: boolean;
  error: string | null;
  onDiscard: () => void;
  onSubmit: () => void;
};

/**
 * 写真の上に、ひとことを書き込む。近況で見えるのと同じ並び
 * （写真を切り取らずに収め、上に店名、下に文字）にして、書いたものがそのまま出ると分かるようにする。
 */
export default function StoryComposer({
  imageUrl,
  shopName,
  shopImageUrl,
  text,
  onTextChange,
  occurrence,
  onOccurrenceChange,
  archiveOptedIn,
  onArchiveOptedInChange,
  submitting,
  error,
  onDiscard,
  onSubmit,
}: Props) {
  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (archiveOptedIn) onSubmit();
  }

  const nearLimit = text.length > MAX_TEXT * 0.9;

  return (
    <form onSubmit={handleSubmit} className="space-y-4" aria-busy={submitting}>
      <div className="relative mx-auto aspect-[3/4] w-full overflow-hidden rounded-card bg-black shadow-lift">
        <Image
          src={imageUrl}
          alt="投稿する写真"
          fill
          sizes="(min-width: 640px) 32rem, 100vw"
          className="select-none object-contain"
          // 端末の中の写真（blob URL）は最適化を通せない
          unoptimized={imageUrl.startsWith("blob:") || imageUrl.startsWith("/api/stories/media/")}
        />

        <div className="absolute inset-x-0 top-0 flex items-center gap-2.5 bg-gradient-to-b from-black/60 to-transparent px-4 pb-8 pt-4">
          {shopImageUrl ? (
            <Image
              src={shopImageUrl}
              alt=""
              width={32}
              height={32}
              // 小さな名札なので最適化は通さない（写真の置き場所のドメインにも左右されない）
              unoptimized
              className="h-8 w-8 shrink-0 rounded-chip object-cover ring-2 ring-white/70"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-chip bg-nicchyo-primary text-sm font-bold text-white"
            >
              {shopName.slice(0, 1)}
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{shopName}</span>
          <button
            type="button"
            onClick={onDiscard}
            disabled={submitting}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-chip bg-black/40 text-white transition hover:bg-black/60 disabled:opacity-45"
            aria-label="写真を選び直す"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="absolute inset-x-0 bottom-0 bg-black/75 px-4 pb-4 pt-3">
          <label htmlFor="post-text" className="sr-only">
            ひとこと（なくても出せます）
          </label>
          <textarea
            id="post-text"
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder="ひとこと添える（なくてもOK）"
            maxLength={MAX_TEXT}
            rows={3}
            className="w-full resize-none bg-transparent text-base leading-relaxed text-white placeholder-white/85 focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]"
          />
          {nearLimit && (
            <p className="text-right text-xs text-white/80">
              {text.length} / {MAX_TEXT}
            </p>
          )}
        </div>
      </div>

      <PostOccurrenceSelect value={occurrence} onChange={onOccurrenceChange} disabled={submitting} />

      <label className="flex cursor-pointer items-start gap-3 rounded-card border border-line bg-white p-4 text-sm leading-relaxed text-nicchyo-ink">
        <input
          type="checkbox"
          checked={archiveOptedIn}
          onChange={(event) => onArchiveOptedInChange(event.target.checked)}
          disabled={submitting}
          required
          className="mt-0.5 h-5 w-5 shrink-0"
        />
        <span>
          <span className="block font-bold">公開期間を確認しました</span>
          <span className="mt-1 block">マップへの掲載が終わった後も、写真とひとことは開催日から1年間、近況の履歴で誰でも見られます。投稿一覧からいつでも非公開にできます。</span>
          <span className="mt-1 block">来場者などが写っている写真は、掲載の許可を得るか、個人が分からないようにしてから投稿してください。</span>
        </span>
      </label>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-btn bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={submitting || !occurrence || !archiveOptedIn}>
        {submitting ? (
          <>
            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
            出しています…
          </>
        ) : (
          <>
            <Send size={18} aria-hidden="true" />
            近況に出す
          </>
        )}
      </Button>
    </form>
  );
}
