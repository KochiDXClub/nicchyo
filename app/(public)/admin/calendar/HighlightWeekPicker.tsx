import { useId, useMemo } from "react";
import { AdminButton, FilterChip, adminChipRowClass } from "@/components/admin";
import { cn } from "@/lib/utils/cn";
import { formatEventDate, listSundaysInRange } from "@/lib/market/calendar";

/**
 * 見どころにする週を選ぶUI。
 *
 * 単発イベントなら選択肢は1つだけ（その日）。連続開催イベントなら
 * 期間内の日曜が並び、個別に選べる（「8月はずっと出店するが、
 * 見どころにしたいのは最初の週だけ」に対応するため）。
 * 「すべて選択」で従来どおり期間全体を見どころにすることもできる。
 */
export function HighlightWeekPicker({
  eventDate,
  endDate,
  selected,
  onChange,
}: {
  eventDate: string;
  endDate: string | null;
  selected: string[];
  onChange: (dates: string[]) => void;
}) {
  const sundays = useMemo(() => listSundaysInRange(eventDate, endDate), [eventDate, endDate]);
  const labelId = useId();
  const hintId = useId();

  const toggle = (dateIso: string) => {
    onChange(
      selected.includes(dateIso)
        ? selected.filter((d) => d !== dateIso)
        : [...selected, dateIso]
    );
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={labelId} className="text-xs font-semibold text-nicchyo-ink/80">
          見どころにする週
        </span>
        {sundays.length > 1 && (
          <div className="flex gap-1">
            <AdminButton variant="ghost" size="sm" onClick={() => onChange(sundays)}>
              すべて選択
            </AdminButton>
            <AdminButton variant="ghost" size="sm" onClick={() => onChange([])}>
              すべて解除
            </AdminButton>
          </div>
        )}
      </div>
      <p id={hintId} className="mt-0.5 text-xs text-nicchyo-ink/70">
        選んだ週だけカードの主役として大きく表示されます。1週につき1件までです
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={hintId}
        className={cn("mt-2", adminChipRowClass)}
      >
        {sundays.map((dateIso) => (
          <FilterChip key={dateIso} active={selected.includes(dateIso)} onClick={() => toggle(dateIso)}>
            {formatEventDate(dateIso)}
          </FilterChip>
        ))}
      </div>
    </div>
  );
}
