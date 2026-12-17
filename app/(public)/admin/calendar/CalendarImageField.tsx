import type { ChangeEvent, Ref } from "react";
import { AdminButton, AdminField } from "@/components/admin";

/**
 * 画像欄。画像があればプレビューと「削除」、無ければファイル選択を出す。
 * 開催ステータスの画像と、予定の画像が同じ形なので、ここに1つだけ置く。
 * 管理画面の部品にファイル選択が無いため、ファイル選択の見た目だけここで揃える。
 */
export function CalendarImageField({
  label,
  url,
  uploading,
  removeDisabled,
  inputDisabled,
  onRemove,
  onFileChange,
  inputRef,
}: {
  label: string;
  url: string | null;
  uploading: boolean;
  removeDisabled?: boolean;
  inputDisabled?: boolean;
  onRemove: () => void;
  onFileChange: (ev: ChangeEvent<HTMLInputElement>) => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  if (url) {
    return (
      <div>
        <p className="text-xs font-semibold text-nicchyo-ink/80">{label}</p>
        <div className="mt-1.5 flex items-center gap-2">
          {/* 管理画面のプレビューなので next/image の最適化は不要 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="プレビュー" className="h-16 w-24 rounded-btn object-cover" />
          <AdminButton size="sm" disabled={removeDisabled} onClick={onRemove}>
            削除
          </AdminButton>
        </div>
      </div>
    );
  }
  return (
    <AdminField label={label} hint={uploading ? "アップロード中..." : "JPG / PNG / WEBP・5MB以内"}>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={inputDisabled}
        onChange={onFileChange}
        className="block w-full text-sm text-nicchyo-ink/70 file:mr-3 file:min-h-tap file:cursor-pointer file:rounded-btn file:border-0 file:bg-nicchyo-ink/5 file:px-3 file:text-xs file:font-semibold file:text-nicchyo-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink"
      />
    </AdminField>
  );
}
