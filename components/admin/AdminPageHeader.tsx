import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import { ADMIN_PAGE_WIDTH_CLASS, type AdminPageWidth } from "./adminPageWidth";

type AdminPageHeaderProps = {
  eyebrow: string;
  title: string;
  /** 初見の人にも役割が伝わる一行説明 */
  description?: string;
  actions?: ReactNode;
  /** 本文と左端をそろえるための幅。AdminPage から渡す */
  width?: AdminPageWidth;
};

/**
 * 管理画面のページ見出し。ふつうは AdminPage が描くので、ページから直接使わない。
 */
export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
  width = "wide",
}: AdminPageHeaderProps) {
  return (
    <div className="border-b border-line bg-white/95 backdrop-blur-sm">
      {/* モバイルは左上のメニューボタンと重ならないよう余白を確保する */}
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:gap-3 sm:px-6",
          ADMIN_PAGE_WIDTH_CLASS[width]
        )}
      >
        <div className="min-w-0 pl-14 lg:pl-0">
          <p className="text-xs font-semibold text-nicchyo-ink/70">{eyebrow}</p>
          <h1 className="text-xl font-bold text-nicchyo-ink sm:text-2xl">{title}</h1>
          {description ? <p className="mt-1 text-xs text-nicchyo-ink/70">{description}</p> : null}
        </div>
        {actions ? (
          <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:shrink-0 sm:flex-nowrap">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}
