import { useId } from "react";
import { AdminButton, AdminField, AdminInput, adminChipRowClass } from "@/components/admin";
import { Badge, type BadgeProps } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { getStatusPresentation, type MarketDayStatus } from "@/lib/market/calendar";
import type { useAdminMarketDays } from "./useAdminMarketDays";
import { CalendarImageField } from "./CalendarImageField";

const STATUS_OPTIONS: { value: MarketDayStatus; hint: string }[] = [
  { value: "open", hint: "通常どおり開催" },
  { value: "cancelled", hint: "荒天などで中止" },
  { value: "special", hint: "特別開催・拡大開催" },
  { value: "closed", hint: "臨時休市" },
];

/** 札の色。開催は良、中止・休市は注意、特別開催は情報 */
const STATUS_BADGE_VARIANT: Record<MarketDayStatus, NonNullable<BadgeProps["variant"]>> = {
  open: "good",
  cancelled: "warning",
  special: "info",
  closed: "warning",
};

/** カードを畳んだままでも今の公開状態が分かる小さな札 */
export function MarketDayStatusChip({ status }: { status: MarketDayStatus | null }) {
  if (!status) {
    return <Badge variant="neutral">未設定</Badge>;
  }
  const { label } = getStatusPresentation(status);
  return <Badge variant={STATUS_BADGE_VARIANT[status]}>{label}</Badge>;
}

/**
 * 開催ステータスの4択切替＋一言。/admin/calendar の日曜カード内に置く。
 *
 * ボタンを押した時点では選ぶだけで公開されない（下書きなしで即座に公開されると
 * 誤操作がそのまま来訪者に見えてしまうため）。「保存する」を押して初めて公開される。
 */
export function MarketDayStatusEditor({
  committedStatus,
  draftStatus,
  noteDraft,
  isDirty,
  isSaving,
  recentNotes,
  image,
  onSelectStatus,
  onSetNoteDraft,
  onSave,
}: {
  committedStatus: MarketDayStatus | null;
  draftStatus: MarketDayStatus | null;
  noteDraft: string;
  isDirty: boolean;
  isSaving: boolean;
  recentNotes: string[];
  /** 画像欄。渡されたときだけ出す（高知市の画面では渡さない） */
  image?: {
    url: string | null;
    uploading: boolean;
    onUpload: (file: File) => void;
    onRemove: () => void;
  };
  onSelectStatus: (status: MarketDayStatus) => void;
  onSetNoteDraft: (note: string) => void;
  onSave: () => void;
}) {
  const statusLabelId = useId();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span id={statusLabelId} className="text-xs font-semibold text-nicchyo-ink/80">
          開催ステータス
        </span>
        {committedStatus ? (
          <Badge variant="neutral">公開中：{getStatusPresentation(committedStatus).label}</Badge>
        ) : (
          <Badge variant="neutral">未設定（通常開催として扱われます）</Badge>
        )}
        {isDirty && <Badge variant="warning">未保存の変更があります</Badge>}
      </div>

      {/* 選ぶだけ。ここではまだ保存しない */}
      <div role="group" aria-labelledby={statusLabelId} className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STATUS_OPTIONS.map((option) => {
          const isSelected = draftStatus === option.value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={isSaving}
              aria-pressed={isSelected}
              onClick={() => onSelectStatus(option.value)}
              className={cn(
                "min-h-tap rounded-btn px-3 py-2.5 text-left text-nicchyo-ink transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink focus-visible:ring-offset-2",
                "disabled:opacity-45",
                isSelected
                  ? "bg-nicchyo-ink/[0.06] ring-2 ring-inset ring-nicchyo-ink"
                  : "bg-white ring-1 ring-inset ring-line hover:bg-nicchyo-ink/[0.04]"
              )}
            >
              <span className="block text-sm font-bold">
                {getStatusPresentation(option.value).label}
              </span>
              <span className="mt-0.5 block text-xs leading-tight text-nicchyo-ink/70">
                {option.hint}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        <AdminField label="一言（任意・200文字まで）">
          <AdminInput
            type="text"
            value={noteDraft}
            disabled={isSaving}
            maxLength={200}
            placeholder="雨天のため中止します／判断は当日朝6時"
            onChange={(e) => onSetNoteDraft(e.target.value)}
          />
        </AdminField>
        {recentNotes.length > 0 && (
          <div className={cn("mt-2", adminChipRowClass)}>
            {recentNotes.map((note) => (
              <AdminButton
                key={note}
                size="sm"
                disabled={isSaving}
                onClick={() => onSetNoteDraft(note)}
                className="max-w-56 font-medium"
                title={note}
              >
                <span className="min-w-0 truncate">{note}</span>
              </AdminButton>
            ))}
          </div>
        )}
      </div>

      {image && (
        <div className="mt-3">
          <CalendarImageField
            label="画像（任意）"
            url={image.url}
            uploading={image.uploading}
            removeDisabled={isSaving || image.uploading}
            inputDisabled={isSaving || image.uploading}
            onRemove={image.onRemove}
            onFileChange={(ev) => {
              const file = ev.target.files?.[0];
              if (file) image.onUpload(file);
              // 同じファイルを選び直せるように値を空に戻す
              ev.target.value = "";
            }}
          />
        </div>
      )}

      <AdminButton
        variant="primary"
        block
        disabled={isSaving || image?.uploading || !draftStatus || !isDirty}
        loading={isSaving}
        loadingText="保存中..."
        title={!draftStatus ? "先にステータスを選んでください" : undefined}
        onClick={onSave}
        className="mt-3"
      >
        保存する（公開されます）
      </AdminButton>
    </div>
  );
}

/**
 * useAdminMarketDays の状態を、ある日曜1日ぶんの MarketDayStatusEditor につなぐ。
 * 運営の /admin/calendar と高知市の /city が同じつなぎ方をするので、ここに1つだけ置く。
 */
export function MarketDayStatusEditorForDate({
  days,
  dateIso,
  withImage = false,
}: {
  days: ReturnType<typeof useAdminMarketDays>;
  dateIso: string;
  /** 画像を扱うか。運営の画面だけ true（画像APIは運営のみ使える） */
  withImage?: boolean;
}) {
  return (
    <MarketDayStatusEditor
      committedStatus={days.committedStatusFor(dateIso)}
      draftStatus={days.draftStatusFor(dateIso)}
      noteDraft={days.noteFor(dateIso)}
      isDirty={days.isDirty(dateIso)}
      isSaving={days.isSaving(dateIso)}
      recentNotes={days.recentNotes}
      image={
        withImage
          ? {
              url: days.imageFor(dateIso),
              uploading: days.isUploadingImage(dateIso),
              onUpload: (file) => void days.uploadImage(dateIso, file),
              onRemove: () => days.setImageDraft(dateIso, null),
            }
          : undefined
      }
      onSelectStatus={(status) => days.setStatusDraft(dateIso, status)}
      onSetNoteDraft={(note) => days.setNoteDraft(dateIso, note)}
      onSave={() =>
        void days.save(
          dateIso,
          days.draftStatusFor(dateIso) ?? "open",
          days.noteFor(dateIso),
          // 画像を扱わない画面では画像キーを送らず、既存の画像を変えない
          withImage ? days.imageDraftFor(dateIso) : undefined
        )
      }
    />
  );
}
