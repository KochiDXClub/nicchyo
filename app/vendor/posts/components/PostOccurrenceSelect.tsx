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
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/vendor/posts/occurrences", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const payload = await res.json() as { occurrences: StoryOccurrence[]; defaultKey: string | null };
        if (controller.signal.aborted) return;
        setOptions(payload.occurrences);
        onChange(payload.occurrences.find((row) => storyOccurrenceKey(row.marketId, row.date) === payload.defaultKey));
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt, onChange]);
  return (
    <div className="space-y-1">
      <label htmlFor="post-occurrence" className="block text-sm font-semibold">開催回</label>
      <select required id="post-occurrence" aria-describedby="post-occurrence-hint" value={value ? storyOccurrenceKey(value.marketId, value.date) : ""}
        disabled={disabled || !options?.length}
        onChange={(event) => onChange(options?.find((option) => storyOccurrenceKey(option.marketId, option.date) === event.target.value))}
        className="min-h-tap w-full rounded-btn border border-line bg-white px-3 text-sm">
        {!value && <option value="" disabled>開催回を選ぶ</option>}
        {options?.map((option) => (
          <option key={storyOccurrenceKey(option.marketId, option.date)} value={storyOccurrenceKey(option.marketId, option.date)}>
            {formatEventDate(option.date)} {option.marketName}
          </option>
        ))}
      </select>
      <p id="post-occurrence-hint" className="text-sm text-nicchyo-ink/70">
        {error ? "開催回を取得できませんでした。"
          : !options ? "開催回を読み込み中"
            : !options.length ? "今後4週間に選べる開催回がありません。"
              : "選んだ市・日の近況に掲載されます。"}
      </p>
      {error && <button type="button" className="min-h-tap underline" onClick={() => { setError(false); setAttempt((n) => n + 1); }}>再読み込み</button>}
    </div>
  );
}
