import { LoadingSpinner } from "@/components/ui";

/**
 * 一覧や面を読み込んでいるあいだの表示（docs/ADMIN_UI.md）。
 * 「読み込み中...」の文字だけを置かず、これを使う（読み上げにも状態が伝わる）。
 */
export function AdminLoadingState({ label = "読み込み中…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-12 text-sm text-nicchyo-ink/70">
      <LoadingSpinner size={20} className="text-nicchyo-ink/40" />
      <span>{label}</span>
    </div>
  );
}
