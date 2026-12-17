import { cn } from "@/lib/utils/cn";
import { ADMIN_PAGE_WIDTH_CLASS, type AdminPageWidth } from "./adminPageWidth";

/**
 * 見出しの下に敷く下線タブの見た目（AdminTabs・InboxTabs で共通。docs/ADMIN_UI.md）。
 * 本文と同じ幅（AdminPage の width）に合わせて左端をそろえる。
 */
export function adminTabListClass(width: AdminPageWidth = "wide") {
  return cn("mx-auto flex w-full gap-1 overflow-x-auto px-4 sm:px-6", ADMIN_PAGE_WIDTH_CLASS[width]);
}

export function adminTabClass(active: boolean, tone: "default" | "danger" = "default") {
  return cn(
    "flex min-h-tap shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-semibold transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-nicchyo-ink",
    active
      ? tone === "danger"
        ? "border-status-critical-fg text-status-critical-fg"
        : "border-nicchyo-ink text-nicchyo-ink"
      : "border-transparent text-nicchyo-ink/70 hover:border-line hover:text-nicchyo-ink"
  );
}
