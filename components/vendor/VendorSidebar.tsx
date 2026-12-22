"use client";

import { usePathname, useRouter } from "next/navigation";
import { House, LogOut, Map as MapIcon, Settings, Store, type LucideIcon } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { useVendorIntentionOpen } from "./useVendorIntentionOpen";
import {
  ConsoleSidebar,
  type ConsoleSidebarAccent,
  type ConsoleSidebarGroup,
  type ConsoleSidebarRailItem,
} from "@/components/navigation/ConsoleSidebar";
import {
  isVendorNavItemCurrent,
  VENDOR_HOME_HREF,
  VENDOR_NAV_GROUP_LABELS,
  visibleVendorNavItems,
  type VendorNavItem,
} from "./vendorNavItems";

// 下部バーのメニューシートと同一の権威ある導線リストを使う（食い違い防止）。
// 見た目と並びは管理画面（AdminSidebar）と同じ ConsoleSidebar が受け持つ：
// PC はアイコンだけの列にして、選んだメインのサブ一覧を右隣に出す。色は出店者ページの主色（amber）を選択中の印にだけ使う

const VENDOR_ACCENT: ConsoleSidebarAccent = { bar: "bg-amber-500", icon: "text-amber-600", dot: "bg-amber-500" };

/** PC のアイコン列に出すメインのアイコン（グループの id ごと） */
const VENDOR_GROUP_ICONS: Record<string, LucideIcon> = {
  home: House,
  main: Store,
  support: Settings,
};

export default function VendorSidebar({
  isOpen,
  onToggle,
  onClose,
}: {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, permissions, logout } = useAuth();
  const navItems = visibleVendorNavItems(permissions.canShop);
  const intentionOpen = useVendorIntentionOpen(navItems.some((item) => item.dimWhenClosed));

  const toItems = (items: VendorNavItem[]) =>
    items.map((item) => ({
      label: item.label,
      href: item.href,
      icon: item.icon,
      description: item.description,
      isActive: isVendorNavItemCurrent(item.href, pathname),
      dimmed: item.dimWhenClosed === true && intentionOpen === false,
    }));

  const groups: ConsoleSidebarGroup[] = [
    {
      id: "home",
      label: "ホーム",
      items: [
        {
          label: "マイ店舗",
          href: VENDOR_HOME_HREF,
          icon: House,
          description: "マイ店舗のホームにもどる",
          isActive: pathname === VENDOR_HOME_HREF,
        },
      ],
    },
    ...(Object.entries(VENDOR_NAV_GROUP_LABELS) as [VendorNavItem["group"], string][]).map(([group, label]) => ({
      id: group,
      label,
      items: toItems(navItems.filter((item) => item.group === group)),
    })),
  ].filter((group) => group.items.length > 0);

  // 管理画面と同じく、いま開いている画面のグループを選び、そのメインだけをアイコン列とサブ一覧に出す
  const activeGroup = groups.find((group) => group.items.some((item) => item.isActive)) ?? null;
  const rail: ConsoleSidebarRailItem[] = groups.map((group) => ({
    id: group.id,
    label: group.label,
    href: group.items[0].href,
    icon: VENDOR_GROUP_ICONS[group.id] ?? House,
    isActive: group === activeGroup,
  }));
  // サブ一覧はメインに2件以上あるときだけ（マイ店舗のように1件だけのメインは出さない）
  const subPanel =
    activeGroup && activeGroup.items.length > 1
      ? { label: activeGroup.label, items: activeGroup.items }
      : null;

  const handleLogout = async () => {
    onClose();
    await logout();
    router.push("/login");
  };

  return (
    <ConsoleSidebar
      isOpen={isOpen}
      onToggle={onToggle}
      onClose={onClose}
      menuLabel="出店者メニュー"
      // スマホは下部バー（VendorNavBar）で代わりの導線を出すので、開閉ボタンは出さない
      showMobileToggle={false}
      // PC は管理画面と同じアイコンだけの列（カーソルを重ねると項目名が広がる）
      collapsible
      rail={rail}
      subPanel={subPanel}
      homeHref={VENDOR_HOME_HREF}
      homeLabel="nicchyo マイ店舗へ"
      subtitle="出店者ページ"
      groups={groups}
      accent={VENDOR_ACCENT}
      userName={user?.name || "出店者"}
      roleLabel="出店者"
      actions={[
        { label: "マップを見る", icon: MapIcon, href: "/map" },
        { label: "ログアウト", icon: LogOut, onClick: handleLogout },
      ]}
    />
  );
}
