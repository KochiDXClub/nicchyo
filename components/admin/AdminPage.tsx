"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import { findAdminNavContext } from "@/lib/admin/adminNav";
import { AdminLayout } from "./AdminLayout";
import { AdminPageHeader } from "./AdminPageHeader";
import { ADMIN_PAGE_WIDTH_CLASS, type AdminPageWidth } from "./adminPageWidth";
import { AdminPageWidthProvider } from "./AdminPageContext";

type AdminPageProps = {
  title: string;
  /**
   * 見出しの下の一行説明。省略するとナビ（lib/admin/adminNav.ts）の説明を使う。
   * ナビと同じ文を二か所に書かないため、画面固有の言い回しが要るときだけ渡す
   */
  description?: string;
  /** 見出しの上の小さな見出し。省略するとナビのメインの名前（「ホーム」「データ管理」など） */
  eyebrow?: string;
  /** 見出しの右に置く、そのページ全体に効く操作（新規作成・書き出しなど） */
  actions?: ReactNode;
  /** 見出しのすぐ下に全幅で敷く帯（AdminTabs・InboxTabs など）。幅は width に自動でそろう */
  tabs?: ReactNode;
  /**
   * 本文の幅。4段階だけ。
   * form … 入力が主役（設定・1件の編集）
   * list … 既定。カードの一覧・受信トレイ
   * wide … 表・グラフが主役（店舗一覧・分析）
   * full … 地図・カレンダーなど画面いっぱいに使うもの
   */
  width?: AdminPageWidth;
  /** 画面の下に固定の操作バーを置くページなど、下の余白を自前で持つとき false */
  withBottomPadding?: boolean;
  children: ReactNode;
};

/**
 * 管理画面の1ページの外枠（docs/ADMIN_UI.md）。
 *
 * サイドバー（AdminLayout）・見出し（AdminPageHeader）・本文の幅と余白を1か所で決める。
 * 見出しと本文の左端は同じ幅でそろう。ページ側で max-w や px を書かない。
 */
export function AdminPage({
  title,
  description,
  eyebrow,
  actions,
  tabs,
  width = "list",
  withBottomPadding = true,
  children,
}: AdminPageProps) {
  const pathname = usePathname();
  const nav = findAdminNavContext(pathname);

  return (
    <AdminLayout withBottomPadding={withBottomPadding}>
      <AdminPageWidthProvider value={width}>
      <AdminPageHeader
        eyebrow={eyebrow ?? nav?.group.label ?? "管理画面"}
        title={title}
        description={description ?? nav?.item.description}
        actions={actions}
        width={width}
      />
      {tabs}
      <div className={cn("mx-auto w-full space-y-8 px-4 py-6 sm:px-6 lg:py-8", ADMIN_PAGE_WIDTH_CLASS[width])}>
        {children}
      </div>
      </AdminPageWidthProvider>
    </AdminLayout>
  );
}
