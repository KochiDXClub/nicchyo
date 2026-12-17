import { useId } from "react";
import {
  AdminActions,
  AdminButton,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminTextarea,
} from "@/components/admin";
import { cn } from "@/lib/utils/cn";
import { formatEventDate, getCategoryPresentation } from "@/lib/market/calendar";
import { getCategoryIcon } from "@/lib/market/categoryIcons";
import { CATEGORY_OPTIONS, type useAdminEvents } from "./useAdminEvents";
import { HistoryTemplatePicker } from "./HistoryTemplatePicker";
import { HighlightWeekPicker } from "./HighlightWeekPicker";
import { CalendarDisclosure } from "./CalendarDisclosure";
import { CalendarImageField } from "./CalendarImageField";

type AdminEvents = ReturnType<typeof useAdminEvents>;

/**
 * 予定の追加・編集フォーム。
 *
 * 以前はどのカードからも独立した全画面オーバーレイで出していたが、
 * どの日の予定を編集しているのか分かりにくいという指摘を受け、該当する
 * 日曜のカードの中にそのまま差し込む形に変えた（page.tsx 側で該当カード内に配置する）。
 */
export function EventForm({ e, onClose }: { e: AdminEvents; onClose: () => void }) {
  const categoryName = useId();
  return (
    <div className="border-t border-line bg-nicchyo-ink/[0.02] px-4 py-4">
      <h3 className="text-base font-bold text-nicchyo-ink">
        {e.editingEvent ? "予定を編集" : `${formatEventDate(e.form.event_date)} に追加`}
      </h3>

      <div className="mt-3 space-y-4">
        {/* 新規追加のときだけ、過去の投稿を下書きとして呼び出せる。
            編集中はすでに内容があるので出さない。 */}
        {!e.editingEvent && (
          <HistoryTemplatePicker events={e.events} onSelect={e.applyHistoryTemplate} />
        )}

        <AdminField label="タイトル" required>
          <AdminInput
            type="text"
            value={e.form.title}
            onChange={(ev) => e.setForm({ ...e.form, title: ev.target.value })}
            maxLength={100}
            placeholder="文旦がはじまりました"
          />
        </AdminField>

        {/* 種別は4つから1つを選ぶので、ラジオボタン（矢印キーで移れる）にしている */}
        <fieldset>
          <legend className="text-xs font-semibold text-nicchyo-ink/80">
            種別
            <span className="ml-1 text-status-critical-fg" aria-hidden="true">
              *
            </span>
            <span className="sr-only">（必須）</span>
          </legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {CATEGORY_OPTIONS.map((option) => {
              const { label } = getCategoryPresentation(option.value);
              const Icon = getCategoryIcon(option.value);
              const isSelected = e.form.category === option.value;
              return (
                <label key={option.value} className="block cursor-pointer">
                  <input
                    type="radio"
                    name={categoryName}
                    value={option.value}
                    checked={isSelected}
                    onChange={() => e.setForm({ ...e.form, category: option.value })}
                    className="peer sr-only"
                  />
                  <span
                    className={cn(
                      "block min-h-tap rounded-btn px-3 py-2 text-nicchyo-ink transition-colors",
                      "peer-focus-visible:ring-2 peer-focus-visible:ring-nicchyo-ink peer-focus-visible:ring-offset-2",
                      isSelected
                        ? "bg-nicchyo-ink/[0.06] ring-2 ring-inset ring-nicchyo-ink"
                        : "bg-white ring-1 ring-inset ring-line hover:bg-nicchyo-ink/[0.04]"
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-sm font-bold">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {label}
                    </span>
                    <span className="mt-0.5 block text-xs leading-tight text-nicchyo-ink/70">
                      {option.hint}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* ここから任意項目。既定では畳んでおき、最小入力で保存できるようにする */}
        <CalendarDisclosure
          label="くわしく設定する（すべて任意）"
          open={e.showOptional}
          onToggle={() => e.setShowOptional(!e.showOptional)}
        >
          <div className="space-y-4">
            <AdminField
              label="いつまで連続で開催するか"
              hint="設定すると、その日までの毎週の日曜に表示されます。空欄ならこの日だけ"
            >
              <AdminInput
                type="date"
                value={e.form.end_date}
                min={e.form.event_date}
                onChange={(ev) => e.setForm({ ...e.form, end_date: ev.target.value })}
              />
            </AdminField>

            <div className="grid grid-cols-2 gap-3">
              <AdminField label="開始時刻">
                <AdminInput
                  type="time"
                  value={e.form.start_time}
                  onChange={(ev) => e.setForm({ ...e.form, start_time: ev.target.value })}
                />
              </AdminField>
              <AdminField label="終了時刻">
                <AdminInput
                  type="time"
                  value={e.form.end_time}
                  onChange={(ev) => e.setForm({ ...e.form, end_time: ev.target.value })}
                />
              </AdminField>
            </div>

            <AdminField label="場所">
              <AdminInput
                type="text"
                value={e.form.location}
                onChange={(ev) => e.setForm({ ...e.form, location: ev.target.value })}
                maxLength={200}
                placeholder="追手筋 東エリア"
              />
            </AdminField>

            <AdminField label="説明">
              <AdminTextarea
                value={e.form.description}
                onChange={(ev) => e.setForm({ ...e.form, description: ev.target.value })}
                maxLength={1000}
                rows={3}
              />
            </AdminField>

            <CalendarImageField
              label="画像"
              url={e.form.image_url || null}
              uploading={e.uploading}
              inputDisabled={e.uploading}
              inputRef={e.fileInputRef}
              onRemove={() => e.setForm({ ...e.form, image_url: "" })}
              onFileChange={(ev) => {
                const file = ev.target.files?.[0];
                if (file) void e.handleUpload(file);
              }}
            />
          </div>
        </CalendarDisclosure>

        <HighlightWeekPicker
          eventDate={e.form.event_date}
          endDate={e.form.end_date || null}
          selected={e.form.highlight_dates}
          onChange={(highlight_dates) => e.setForm({ ...e.form, highlight_dates })}
        />

        <AdminCheckbox
          label="公開する"
          checked={e.form.is_published}
          onChange={(ev) => e.setForm({ ...e.form, is_published: ev.target.checked })}
        />
      </div>

      <AdminActions className="mt-4">
        <AdminButton onClick={onClose} disabled={e.saving}>
          キャンセル
        </AdminButton>
        <AdminButton
          variant="primary"
          onClick={() => void e.handleSave()}
          disabled={!e.form.title.trim() || !e.form.event_date || e.saving}
          loading={e.saving}
          loadingText="保存中..."
        >
          {e.editingEvent ? "更新する" : "追加する"}
        </AdminButton>
      </AdminActions>
    </div>
  );
}
