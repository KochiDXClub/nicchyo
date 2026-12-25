"use client";

import { createContext, useContext } from "react";
import type { AdminPageWidth } from "./adminPageWidth";

/**
 * AdminPage が決めた本文の幅を、中のタブ（AdminTabs・InboxTabs）へ配る。
 * タブに width を渡し忘れても、見出し・タブ・本文の左端がそろう。
 */
const AdminPageWidthContext = createContext<AdminPageWidth | null>(null);

export const AdminPageWidthProvider = AdminPageWidthContext.Provider;

/** 明示した幅 → AdminPage の幅 → wide（AdminPage の外で使う古い画面）の順に決める */
export function useAdminPageWidth(explicit?: AdminPageWidth): AdminPageWidth {
  const fromPage = useContext(AdminPageWidthContext);
  return explicit ?? fromPage ?? "wide";
}
