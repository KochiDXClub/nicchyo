import { AdminButton } from "./AdminButton";

/**
 * 一覧で行を選んだときに出る、一括操作の帯。選んだ件数と「解除」、操作ボタン（children）を並べる。
 */
export function BulkActionBar({
  count,
  unit = "件",
  onClear,
  children,
}: {
  count: number;
  unit?: string;
  onClear: () => void;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div
      role="region"
      aria-label="一括操作"
      // スマホ幅では画面の下に貼りつける（画面全体がスクロールするので、上に置くと選んでいる間に見えなくなる）
      className="fixed inset-x-0 bottom-0 z-20 flex flex-col gap-2 bg-info-bg p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ring-1 ring-info-line sm:static sm:mb-3 sm:flex-row sm:items-center sm:justify-between sm:rounded-card sm:pb-3"
    >
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-nicchyo-ink">
          {count}
          {unit}選択中
        </span>
        <AdminButton variant="ghost" size="sm" onClick={onClear}>
          解除
        </AdminButton>
      </div>
      <div className="-mx-3 flex flex-nowrap gap-2 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">{children}</div>
    </div>
  );
}
