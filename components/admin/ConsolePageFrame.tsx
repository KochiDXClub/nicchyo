"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import { AdminPageHeader } from "./AdminPageHeader";
import { AdminPageWidthProvider } from "./AdminPageContext";
import { ADMIN_PAGE_WIDTH_CLASS, type AdminPageWidth } from "./adminPageWidth";

type ConsolePageFrameProps = {
  title: string;
  eyebrow: string;
  description?: string;
  actions?: ReactNode;
  tabs?: ReactNode;
  width?: AdminPageWidth;
  children: ReactNode;
};

/** 管理・高知市で共通の見出しと本文。認証、ナビ項目、API は各コンソールの責務。 */
export function ConsolePageFrame({
  title, eyebrow, description, actions, tabs, width = "list", children,
}: ConsolePageFrameProps) {
  return (
    <AdminPageWidthProvider value={width}>
      <AdminPageHeader eyebrow={eyebrow} title={title} description={description} actions={actions} width={width} />
      {tabs}
      <div className={cn("mx-auto w-full space-y-8 px-4 py-6 sm:px-6 lg:py-8", ADMIN_PAGE_WIDTH_CLASS[width])}>
        {children}
      </div>
    </AdminPageWidthProvider>
  );
}
