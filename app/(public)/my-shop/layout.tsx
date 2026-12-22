"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useAppPathname } from "@/lib/i18n/useAppPathname";
import VendorAccessGate from "@/components/vendor/VendorAccessGate";
import VendorNavBar from "@/components/vendor/VendorNavBar";
import VendorSidebar from "@/components/vendor/VendorSidebar";
import {
  CONSOLE_SIDEBAR_RAIL_OFFSET_CLASS,
  CONSOLE_SIDEBAR_RAIL_WITH_PANEL_OFFSET_CLASS,
} from "@/components/navigation/ConsoleSidebar";
import { hasVendorSubPanel } from "@/components/vendor/vendorNavItems";
import { useAuth } from "@/lib/auth/AuthContext";
import { useBodyScrollLock } from "@/lib/ui/bodyScrollLock";
import VendorTourHost from "@/components/vendor/tour/VendorTourHost";
import { findVendorTourPage } from "@/lib/vendor/tours";
import { isAnalyticsOptedOut } from "@/lib/analytics/consentClient";

export default function MyShopLayout({ children }: { children: ReactNode }) {
  const pathname = useAppPathname();
  const { permissions } = useAuth();
  // 出店者ページも管理画面と同じサイドバーを出す（サブ一覧のあるページは本文もその分だけ右へ寄せる）
  const hasSubPanel = hasVendorSubPanel(pathname, permissions.canShop);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    setIsSidebarOpen(false);
  }, [pathname]);

  // サイドバーを開いているあいだは背面を固定する（重なる固定と数を合わせる共通の仕組み）
  useBodyScrollLock(isSidebarOpen);

  useEffect(() => {
    if (pathname !== "/my-shop") return;
    // 解析を止めている端末では記録しない（/privacy のスイッチはここにも効く）
    if (isAnalyticsOptedOut()) return;

    const endpoint = "/api/analytics/home-visit";
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([], { type: "application/json" });
      navigator.sendBeacon(endpoint, blob);
      return;
    }

    void fetch(endpoint, {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }, [pathname]);

  // にちよさんの質問ページは、にちよさんと質問だけを出す（下のナビも出さない）

  return (
    <VendorAccessGate kicker="My shop">
      <div
        className={`min-h-screen bg-nicchyo-base pt-14 ${
          hasSubPanel ? CONSOLE_SIDEBAR_RAIL_WITH_PANEL_OFFSET_CLASS : CONSOLE_SIDEBAR_RAIL_OFFSET_CLASS
        }`}
      >
        <VendorSidebar
          isOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((v) => !v)}
          onClose={() => setIsSidebarOpen(false)}
        />
        {/* 下部ナビ（VendorNavBar）に隠れないよう、余白は /vendor のレイアウトと同じくここで持つ（PC は下部ナビを出さないので余白も要らない）。
            各ページは自分で下の余白を足さない */}
        <div
          className="pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] lg:pb-0"
          style={
            {
              // 画面の説明を開く「?」が見出しの右端に重ならないよう、PageTitle の右を空ける
              ...(findVendorTourPage(pathname) ? { "--page-title-end-gap": "3rem" } : {}),
            } as CSSProperties
          }
        >
          {children}
        </div>
      </div>
      <VendorNavBar />
      <VendorTourHost />
    </VendorAccessGate>
  );
}
