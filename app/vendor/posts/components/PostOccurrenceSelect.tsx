"use client";

import { useEffect, useState } from "react";
import { formatEventDate } from "@/lib/market/calendar";
import { storyOccurrenceKey, type StoryOccurrence } from "@/lib/story/occurrences";

export default function PostOccurrenceSelect({ value, onChange, disabled }: {
  value?: StoryOccurrence;
  onChange: (value?: StoryOccurrence) => void;
  disabled: boolean;
}) {
  const [options, setOptions] = useState<StoryOccurrence[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/stories?options=1", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const payload = await res.json() as { occurrences: StoryOccurrence[] };
        setOptions(payload.occurrences);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  return (
    <div className="space-y-1">
      <label htmlFor="post-occurrence" className="block text-sm font-semibold">開催回（任意）</label>
      <select id="post-occurrence" aria-describedby="post-occurrence-hint" value={value ? storyOccurrenceKey(value.marketId, value.date) : ""}
        disabled={disabled || !options?.length}
        onChange={(event) => onChange(options?.find((option) => storyOccurrenceKey(option.marketId, option.date) === event.target.value))}
        className="min-h-tap w-full rounded-btn border border-line bg-white px-3 text-sm">
        <option value="">指定なし</option>
        {options?.map((option) => (
          <option key={storyOccurrenceKey(option.marketId, option.date)} value={storyOccurrenceKey(option.marketId, option.date)}>
            {formatEventDate(option.date)} {option.marketName}
          </option>
        ))}
      </select>
      <p id="post-occurrence-hint" className="text-sm text-nicchyo-ink/70">
        {error ? "開催回を取得できません。指定なしで投稿できます。"
          : !options ? "開催回を読み込み中"
            : "選んだ市・日の近況にひもづきます。指定しなくても投稿できます。"}
      </p>
    </div>
  );
}
