"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Mail, Map as MapIcon, Megaphone } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  BottomNavBackBar,
  BottomNavLink,
  MenuDivider,
  MenuRow,
  MenuSheet,
  MenuToggleButton,
  MenuUserRow,
} from "@/components/navigation/MenuSheet";
import { VENDOR_HOME_HREF, visibleVendorNavItems } from "./vendorNavItems";
import { useVendorIntentionOpen } from "./useVendorIntentionOpen";


/**
 * 出店者向けの下部バーとメニューシート。
 * 見た目と操作感は来訪者向けの NavigationBar と同じ部品（components/navigation/MenuSheet）で揃える。
 */
export default function VendorNavBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, permissions } = useAuth();
  const navItems = visibleVendorNavItems(permissions.canShop);
  // 下部バーに常設している「連絡」「投稿」は、メニューでは重ねて出さない
  const mainItems = navItems.filter((item) => item.group === "main" && !item.inBottomBar);
  const supportItems = navItems.filter((item) => item.group === "support");
  const intentionOpen = useVendorIntentionOpen(navItems.some((item) => item.dimWhenClosed));
  const [sheetOpen, setSheetOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const isHome = pathname === VENDOR_HOME_HREF;
  // /vendor/* はPCでサイドバーが出るので下部バーはlg以上で隠す。
  // /my-shop* はサイドバーが無いので全サイズで表示する。
  const inVendorConsole = pathname?.startsWith("/vendor") ?? false;

  // 背面スクロールの固定・Esc・フォーカスは MenuSheet が受け持つ
  // ルート変更でシートを閉じる
  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  const closeSheet = useCallback(() => setSheetOpen(false), []);

  const go = (href: string) => {
    setSheetOpen(false);
    router.push(href);
  };

  const handleLogout = async () => {
    setSheetOpen(false);
    await logout();
    router.push("/login");
  };

  return (
    <>
      {/* ── メニューシート ───────────────────────────────── */}
      <MenuSheet
        open={sheetOpen}
        onClose={closeSheet}
        label="出店者メニュー"
        returnFocusRef={menuButtonRef}
      >
        {user?.name && (
          <>
            <MenuUserRow
              name={user.name}
              avatarUrl={user.avatarUrl}
              roleLabel="出店者"
              onClick={() => go("/vendor/account")}
            />
            <MenuDivider />
          </>
        )}

        {/* ─ お店の運営で使うページ ─ */}
        {mainItems.map((item) => (
          <MenuRow
            key={item.href}
            icon={item.icon}
            label={item.label}
            muted={item.dimWhenClosed === true && intentionOpen === false}
            onClick={() => go(item.href)}
          />
        ))}

        {/* ─ 使い方・設定・マップ ─ */}
        <MenuDivider />
        {supportItems.map((item) => (
          <MenuRow key={item.href} icon={item.icon} label={item.label} muted onClick={() => go(item.href)} />
        ))}
        <MenuRow icon={MapIcon} label="マップを見る" muted onClick={() => go("/map")} />

        {/* ─ ログアウト ─ */}
        <MenuDivider />
        <MenuRow icon={LogOut} label="ログアウト" muted onClick={handleLogout} />
      </MenuSheet>

      {/* ── 下部バー ─────────────────────────────────────── */}
      <nav
        aria-label="出店者のナビゲーション"
        className={`fixed bottom-0 left-0 right-0 z-[9997] border-t border-line bg-white/90 text-sm leading-none shadow-sm backdrop-blur-md ${
          inVendorConsole ? "lg:hidden" : ""
        }`}
        style={{ paddingBottom: "var(--safe-bottom, 0px)" }}
      >
        {isHome ? (
          <div className="mx-auto flex h-14 max-w-lg items-center">
            {/* 店舗情報への導線はメニューシート（VENDOR_NAV_ITEMS）に残してある */}
            <BottomNavLink href="/vendor/inquiries" label="連絡" icon={Mail} />
            <MenuToggleButton
              open={sheetOpen}
              onClick={() => setSheetOpen((v) => !v)}
              buttonRef={menuButtonRef}
            />
            <BottomNavLink href="/vendor/posts" label="投稿" icon={Megaphone} />
          </div>
        ) : (
          <BottomNavBackBar label="マイ店舗へ戻る" onClick={() => router.push(VENDOR_HOME_HREF)} />
        )}
      </nav>
    </>
  );
}
