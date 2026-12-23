/**
 * 管理画面の本文の幅（docs/ADMIN_UI.md）。
 * 見出し（AdminPageHeader）・タブ（AdminTabs）・本文（AdminPage）が同じ値を読み、左端をそろえる。
 */
export type AdminPageWidth = "form" | "list" | "wide" | "full";

export const ADMIN_PAGE_WIDTH_CLASS: Record<AdminPageWidth, string> = {
  form: "max-w-3xl",
  list: "max-w-5xl",
  wide: "max-w-7xl",
  full: "max-w-none",
};
