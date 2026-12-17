import { Repeat, Star } from "lucide-react";
import { AdminButton } from "@/components/admin";
import { Badge } from "@/components/ui";
import {
  formatEventPeriod,
  formatEventTime,
  getCategoryPresentation,
  isHighlightSunday,
  normalizeCategory,
  normalizeHighlightDates,
  type MarketEvent as PublicMarketEvent,
} from "@/lib/market/calendar";
import { getCategoryIcon } from "@/lib/market/categoryIcons";
import type { MarketEvent } from "@/app/api/admin/events/route";

/** 公開側と同じ判定を使うため、管理APIの行を公開側の型に寄せる */
export function toPublicEvent(event: MarketEvent): PublicMarketEvent {
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    event_date: event.event_date,
    end_date: event.end_date ?? null,
    start_time: event.start_time,
    end_time: event.end_time,
    location: event.location,
    category: normalizeCategory(event.category),
    image_url: event.image_url ?? null,
    highlight_dates: normalizeHighlightDates(event.highlight_dates),
  };
}

export function EventRow({
  event,
  sundayIso,
  deleting,
  onEdit,
  onDelete,
  onTogglePublish,
}: {
  event: MarketEvent;
  /** どの日曜の枠に出しているか。null なら表示範囲外の枠 */
  sundayIso: string | null;
  deleting: boolean;
  onEdit: (event: MarketEvent) => void;
  onDelete: (event: MarketEvent) => Promise<void>;
  onTogglePublish: (event: MarketEvent) => Promise<void>;
}) {
  const publicEvent = toPublicEvent(event);
  const { label } = getCategoryPresentation(publicEvent.category);
  const CategoryIcon = getCategoryIcon(publicEvent.category);
  const time = formatEventTime(event.start_time, event.end_time);
  const isContinuous = Boolean(event.end_date && event.end_date > event.event_date);
  // 連続開催の予定は同じ内容が複数の日曜に並ぶので、どの回を見ているか分かるようにする
  const showsRepeat = isContinuous && sundayIso !== null;
  // 見どころは週単位なので、この行がどの日曜の枠かで判定する。
  // 表示範囲外（sundayIso===null）のときは「どこかの週で見どころか」で代用する
  const isHighlightHere =
    sundayIso !== null
      ? isHighlightSunday(publicEvent, sundayIso)
      : publicEvent.highlight_dates.length > 0;

  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={event.is_published ? "good" : "neutral"}>
            {event.is_published ? "公開中" : "非公開"}
          </Badge>
          <Badge variant="neutral">
            <CategoryIcon className="h-4 w-4" aria-hidden="true" />
            {label}
          </Badge>
          {isHighlightHere && (
            <Badge variant="info">
              <Star className="h-4 w-4" aria-hidden="true" />
              見どころ
            </Badge>
          )}
          {showsRepeat && (
            <Badge variant="neutral">
              <Repeat className="h-4 w-4" aria-hidden="true" />
              連続 {formatEventPeriod(publicEvent)}
            </Badge>
          )}
          {sundayIso === null && (
            <span className="text-xs text-nicchyo-ink/70">{formatEventPeriod(publicEvent)}</span>
          )}
        </div>
        <p className="mt-1 font-semibold text-nicchyo-ink">{event.title}</p>
        {(time ?? event.location) && (
          <p className="mt-0.5 text-xs text-nicchyo-ink/70">
            {time}
            {time && event.location ? " · " : ""}
            {event.location}
          </p>
        )}
        {event.description && (
          <p className="mt-1 line-clamp-2 text-sm text-nicchyo-ink/80">{event.description}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        <AdminButton size="sm" onClick={() => void onTogglePublish(event)}>
          {event.is_published ? "非公開にする" : "公開する"}
        </AdminButton>
        <AdminButton size="sm" onClick={() => onEdit(event)}>
          編集
        </AdminButton>
        <AdminButton
          size="sm"
          variant="dangerSecondary"
          onClick={() => void onDelete(event)}
          disabled={deleting}
        >
          削除
        </AdminButton>
      </div>
    </div>
  );
}
