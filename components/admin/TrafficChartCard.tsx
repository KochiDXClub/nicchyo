"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils/cn";
import { AdminPanel } from "./AdminSection";
import { FilterChip } from "./ReviewToolbar";
import { adminChipRowClass } from "./adminChipStyles";

export type TrafficGranularity = "day" | "week" | "month" | "year";

export type TrafficPoint = {
  key: string;
  label: string;
  value: number;
};

const GRANULARITY_LABELS: Record<TrafficGranularity, string> = {
  day: "日あたり",
  week: "週あたり",
  month: "月あたり",
  year: "年あたり",
};

/** 棒の本数がこれより多いと、スマホ幅では棒の上の数字と1本おきの目盛りを省く */
const DENSE_POINTS = 7;

/**
 * 「12/8-12/14」のような期間の目盛りを、ハイフンの後ろで折り返せるようにする。
 * 数字の前のハイフンでは通常折り返さないため、表示のときだけ幅のない改行位置を足す
 */
function breakableAxisLabel(label: string) {
  return label.replace(/-/g, "-\u200B");
}

/** 凡例の点と名前（グラフの見出しの右に置く） */
export function TrafficLegend({ items }: { items: { label: string; dotClassName: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-nicchyo-ink/70">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-2">
          <span className={cn("h-2.5 w-2.5 rounded-full", item.dotClassName)} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

type Props = {
  title: string;
  /** 棒の色。トークンのクラス（bg-nicchyo-ink など）を渡す */
  barClassName: string;
  dotClassName: string;
  legendLabel: string;
  seriesByGranularity: Record<TrafficGranularity, TrafficPoint[]>;
};

export default function TrafficChartCard({
  title,
  barClassName,
  dotClassName,
  legendLabel,
  seriesByGranularity,
}: Props) {
  const [granularity, setGranularity] = useState<TrafficGranularity>("day");
  const points = useMemo(
    () => seriesByGranularity[granularity] ?? [],
    [seriesByGranularity, granularity]
  );
  const max = useMemo(() => Math.max(...points.map((p) => p.value), 1), [points]);

  const yTicks = useMemo(() => {
    const step = Math.ceil(max / 3);
    return [0, step, step * 2, step * 3].filter((v) => v <= max * 1.1 + 1);
  }, [max]);

  const dense = points.length > DENSE_POINTS;

  return (
    <AdminPanel
      as="section"
      title={title}
      actions={<TrafficLegend items={[{ label: legendLabel, dotClassName }]} />}
    >
      <div className="space-y-5">
        <div role="group" aria-label="集計の単位" className={adminChipRowClass}>
          {(Object.keys(GRANULARITY_LABELS) as TrafficGranularity[]).map((key) => (
            <FilterChip key={key} size="sm" active={granularity === key} onClick={() => setGranularity(key)}>
              {GRANULARITY_LABELS[key]}
            </FilterChip>
          ))}
        </div>

        <div className="flex gap-2">
          {/* Y軸 */}
          <div className="flex h-44 w-10 shrink-0 flex-col-reverse justify-between text-right">
            {yTicks.map((tick) => (
              <span key={tick} className="text-xs leading-none tabular-nums text-nicchyo-ink/70">
                {tick}
              </span>
            ))}
          </div>

          {/* グラフ本体 */}
          <div className="min-w-0 flex-1">
            <div className="flex h-44 items-end gap-1 border-b border-line">
              {points.map((point) => (
                <div key={point.key} className="flex h-full min-w-0 flex-1 flex-col justify-end">
                  {point.value > 0 && (
                    <p
                      className={cn(
                        "mb-0.5 text-center text-xs font-semibold tabular-nums text-nicchyo-ink/70",
                        dense && "hidden sm:block"
                      )}
                    >
                      {point.value}
                    </p>
                  )}
                  <div
                    className={cn("w-full rounded-t", barClassName)}
                    style={{
                      height: `${Math.max((point.value / max) * 100, point.value > 0 ? 5 : 0)}%`,
                    }}
                  />
                </div>
              ))}
            </div>
            {/* X軸ラベル */}
            <div className="mt-1.5 flex gap-1">
              {points.map((point, index) => (
                <div
                  key={point.key}
                  className={cn(
                    "min-w-0 flex-1 text-center text-xs leading-tight text-nicchyo-ink/70",
                    dense && index % 2 === 1 && "invisible sm:visible"
                  )}
                >
                  {breakableAxisLabel(point.label)}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AdminPanel>
  );
}
