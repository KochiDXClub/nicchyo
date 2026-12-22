// 出店者ナビの唯一の権威ある導線リスト。
// VendorNavBar（下部バーのメニューシート）と VendorSidebar（PC）の両方が
// これを参照することで、項目の食い違いを防ぐ。
//
// 来訪者向けメニューと揃えるため、絵文字ではなく線の太さを合わせたアイコンを使う
// （絵文字は端末ごとに絵柄が変わって揃わない）。

import {
  BarChart3,
  CalendarClock,
  CircleHelp,
  Mail,
  Megaphone,
  Sparkles,
  Store,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ShopPermission } from "@/lib/vendor/shopPermissions";

export type VendorNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
  /**
   * main: お店の運営で使うページ（メニューで大きく出す）
   * support: 使い方・設定など補助的なページ（来訪者メニューの「nicchyoについて」と同じく控えめに出す）
   */
  group: "main" | "support";
  /** この導線を出すのに要る操作権限。無ければ店舗のメンバー全員に出す（代表者は常に全部出る） */
  permission?: ShopPermission;
  /** スマホの下部バーに常設している導線。下部バーと重なるので、メニューシートには出さない（PCのサイドバーには出す） */
  inBottomBar?: boolean;
  /** 受付中でない時は文字を薄くする（出店意向調査のように、受付期間だけ使える導線） */
  dimWhenClosed?: boolean;
};

/** 出店者ページのホーム（マイ店舗） */
export const VENDOR_HOME_HREF = "/my-shop";

/**
 * グループの見出し（PCのサイドバーで使う）。group を足したら、ここにも足さないと型エラーになる。
 * 「運営」はこのアプリでは主催側を指すので、main の見出しには使わない（「運営・市役所との連絡」と紛れる）
 */
export const VENDOR_NAV_GROUP_LABELS: Record<VendorNavItem["group"], string> = {
  main: "お店のこと",
  support: "使い方・設定",
};

export const VENDOR_NAV_ITEMS: VendorNavItem[] = [
  { label: "運営・市役所との連絡", href: "/vendor/inquiries", icon: Mail, description: "お知らせを見る・質問や相談を送る", group: "main", permission: "inquiries", inBottomBar: true },
  // 下部バーの「店舗情報」枠は「連絡」に差し替えたため、店舗情報への導線はここが主になる
  { label: "店舗情報を更新", href: "/vendor/store", icon: Store, description: "商品・写真・出店日をまとめて見直す", group: "main", permission: "store_edit" },
  { label: "来季の出店の希望", href: "/vendor/intention", icon: CalendarClock, description: "来季の区画・出店の頻度・出たい月を答える", group: "main", permission: "store_edit", dimWhenClosed: true },
  { label: "近況を出す", href: "/vendor/posts", icon: Megaphone, description: "今日のおすすめを伝える・これまでの投稿を見返す", group: "main", permission: "post", inBottomBar: true },
  { label: "お店の分析", href: "/vendor/analytics", icon: BarChart3, description: "見られた回数とお客さんの反応", group: "main", permission: "analytics" },
  // メニューのカードは幅が狭いので短い名前にする。画面の見出しは「にちよさんが覚えちゅうこと」
  { label: "にちよさんの覚えごと", href: "/vendor/ai-knowledge", icon: Sparkles, description: "にちよさんが覚えちゅうことを見る・直す", group: "main", permission: "ai_notes" },
  { label: "よくある質問", href: "/vendor/help", icon: CircleHelp, description: "困ったときに一覧から探す", group: "support" },
  // メンバー一覧はメンバーなら誰でも見られるので、権限を付けない（招待・権限の変更は、画面の中で権限のある人にだけ出る）
  { label: "メンバー管理", href: "/vendor/members", icon: Users, description: "お店のメンバーを見る・家族やスタッフを招待する", group: "support" },
  { label: "アカウント設定", href: "/vendor/account", icon: UserRound, description: "名前と写真・お店を抜ける・退会", group: "support" },
];

/** 自分の権限で使える導線だけを返す（権限のない画面へ案内して、API で断られるのを避ける） */
export function visibleVendorNavItems(canShop: (permission: ShopPermission) => boolean): VendorNavItem[] {
  return VENDOR_NAV_ITEMS.filter((item) => !item.permission || canShop(item.permission));
}

/**
 * PC のサイドバーで、選んだメインのサブ一覧を出すか（管理画面の getAdminSubPanelGroup と同じ判定）。
 * レイアウトの本文の余白をサブ一覧ぶん広げるかどうかを、サイドバーの描画と必ず一致させるために使う。
 */
export function hasVendorSubPanel(pathname: string | null, canShop: (permission: ShopPermission) => boolean): boolean {
  const items = visibleVendorNavItems(canShop);
  const current = items.find((item) => isVendorNavItemCurrent(item.href, pathname));
  if (!current) return false;
  return items.filter((item) => item.group === current.group).length > 1;
}

/**
 * 導線（VENDOR_NAV_ITEMS）に無いが、権限が要る画面。マイ店舗の下の、店舗情報まわりの画面。
 * URL を直接開かれたときの案内（VendorAccessGate）に使う。
 */
const EXTRA_PAGE_PERMISSIONS: { prefix: string; permission: ShopPermission }[] = [
  { prefix: "/my-shop/schedule", permission: "store_edit" },
  { prefix: "/vendor/intention", permission: "store_edit" },
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** いま開いている画面が、その導線（配下の画面を含む）か */
export function isVendorNavItemCurrent(href: string, pathname: string | null): boolean {
  return pathname != null && matchesPrefix(pathname, href);
}

/** その画面を使うのに要る権限。権限が要らない画面（マイ店舗のホーム・使い方・メンバー管理・アカウント設定など）は undefined */
export function requiredPermissionForPath(pathname: string | null): ShopPermission | undefined {
  if (!pathname) return undefined;
  const nav = VENDOR_NAV_ITEMS.find((item) => item.permission && matchesPrefix(pathname, item.href));
  if (nav) return nav.permission;
  return EXTRA_PAGE_PERMISSIONS.find((page) => matchesPrefix(pathname, page.prefix))?.permission;
}
