import { useId, type ReactNode } from "react";
import { AdminPanel } from "@/components/admin";

/**
 * 「開く／閉じる」で中身を出し入れする枠。予定フォームの任意項目と、
 * 過去の投稿から下書きを作る欄が同じ形なので、ここに1つだけ置く。
 * 開閉の状態は呼び出し側が持つ。
 */
export function CalendarDisclosure({
  label,
  open,
  onToggle,
  children,
}: {
  label: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const contentId = useId();
  return (
    <AdminPanel padding="none">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        className="flex min-h-tap w-full items-center justify-between gap-3 px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-nicchyo-ink"
      >
        <span className="text-xs font-semibold text-nicchyo-ink/80">{label}</span>
        <span className="shrink-0 text-xs text-nicchyo-ink/70">{open ? "閉じる" : "開く"}</span>
      </button>
      {open && (
        <div id={contentId} className="border-t border-line px-4 py-4">
          {children}
        </div>
      )}
    </AdminPanel>
  );
}
