/**
 * 管理画面ナビゲーションの単一情報源
 *
 * 【設計方針】
 * - 管理画面の項目はここだけで定義する。サイドバー・ハンバーガー・ダッシュボードは
 *   すべてこの定義を読む。2箇所で手動同期していたことによる項目の抜け漏れを防ぐ。
 * - グループは「機能の種類」ではなく「運用のリズムと目的」で分ける。
 *   毎週触るものと、滅多に触らない危険な設定を同じ平面に並べないための区分け。
 * - 表示可否は項目単位ではなくグループ単位で判定する。モデレーターに歯抜けの一覧を
 *   見せず、担当範囲が画面から伝わるようにする。
 *
 * 【現時点の到達性について】
 * - `app/(public)/admin/layout.tsx` のガードは `isAdmin()` のみを通すため、
 *   現状 `/admin/*` に到達できるのは admin ロールだけ。
 * - したがって `access: "moderator" / "contentModerator"` の区分は、moderator に
 *   管理画面の一部を開放する将来の対応に備えた準備であり、今は admin 以外に
 *   このナビが表示される場面はない。開放する際は layout 側の認可を先に見直すこと。
 */

import {
  Crosshair,
  Activity,
  Timer,
  BarChart3,
  Bot,
  CalendarDays,
  ClipboardList,
  Database,
  FileText,
  Frame,
  Gauge,
  Home,
  Inbox,
  LayoutDashboard,
  Map as MapIcon,
  MapPin,
  MapPinned,
  Megaphone,
  ScrollText,
  Settings,
  Stethoscope,
  Store,
  Tags,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PermissionCheck } from "@/lib/auth/types";

/** ナビ項目の表示可否を決める権限の種類 */
export type AdminNavAccess = "admin" | "moderator" | "contentModerator";

export interface AdminNavItem {
  /** 表示ラベル */
  label: string;
  /** リンク先 */
  href: string;
  /** アイコン（lucide-react。絵文字は使わない） */
  icon: LucideIcon;
  /** 一覧に添える一行説明。初見でも役割が分かるようにする */
  description: string;
  /** この項目を見られる権限。未指定はグループの権限を継承する */
  access?: AdminNavAccess;
  /** 新着の件数の赤いバッジを出す項目か（inbox=受信トレイの新着の合計） */
  badgeKey?: "inbox";
  /**
   * この項目の中の画面（タブで行き来するページ）。サイドバーでは同じ項目が選択状態になる。
   * ナビには載せず、項目の中のタブから開く（例: 受信トレイの中の通報・問い合わせ）
   */
  relatedHrefs?: string[];
}

export interface AdminNavGroup {
  /** メインのID（テストやアンカーで使う） */
  id: string;
  /** メインの名前（左のアイコン列の見出し・モバイルの見出し） */
  label: string;
  /** メインのアイコン（左のアイコン列） */
  icon: LucideIcon;
  /** このグループを見られる権限 */
  access: AdminNavAccess;
  items: AdminNavItem[];
}

/**
 * 管理画面のナビゲーション定義
 *
 * 構成は「メイン（左のアイコン列）→ サブ（メインを選ぶと常に出る一覧）」の2段。
 * メインは `ADMIN_NAV_GROUPS` の1件、サブはその `items`。サブが1件だけのメイン（マップ編集）は
 * サブ一覧を出さず、メインを押すとそのページへ行く。
 * 並び順はそのまま画面の並び順になる。新しい管理機能を追加するときは、必ずどこかのメインの
 * サブに入れる（入らないなら、そもそも置き場所を再検討する）。
 */
export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: "home",
    label: "ホーム",
    icon: Home,
    access: "contentModerator",
    items: [
      {
        label: "ダッシュボード",
        href: "/admin/dashboard",
        icon: LayoutDashboard,
        description: "未対応の件数と今週の状況をまとめて確認する",
      },
      {
        label: "日曜市カレンダー",
        href: "/admin/calendar",
        icon: CalendarDays,
        description: "開催ステータスの切替と、出店予定・イベントの入稿をまとめて行う",
        access: "admin",
      },
      {
        label: "出店予定管理",
        href: "/admin/market-schedule",
        icon: CalendarDays,
        description: "場所と店舗ごとの出店日・繰り返し・休みを管理する",
        access: "admin",
      },
      {
        label: "出店意向調査",
        href: "/admin/vendor-intention",
        icon: ClipboardList,
        description: "来季の出店意向を集める受付期間を作り、開く・閉じる",
        access: "admin",
      },
      {
        label: "受信トレイ",
        href: "/admin/notifications",
        icon: Inbox,
        description: "届いたもの（通知・通報・問い合わせ・出店者連絡）をタブで切り替えて確認し、対応する",
        badgeKey: "inbox",
        relatedHrefs: ["/admin/reports", "/admin/inquiries", "/admin/vendor-inquiries"],
      },
      {
        label: "お知らせ",
        href: "/admin/outbox",
        icon: Megaphone,
        description: "出店者へのお知らせや、登録ユーザーへのお知らせメールを送る",
        access: "admin",
      },
      {
        label: "投稿の確認",
        href: "/admin/content",
        icon: FileText,
        description: "出店者の投稿を確認し、必要なら非公開にする",
      },
    ],
  },
  {
    id: "data",
    label: "データ管理",
    icon: Database,
    access: "admin",
    items: [
      {
        label: "サイト文言",
        href: "/admin/site-copy",
        icon: FileText,
        description: "FAQ・紹介ページ・マップ案内の文言を編集して公開する",
      },
      {
        label: "店舗",
        href: "/admin/shops",
        icon: Store,
        description: "店舗情報の確認と編集を行う",
      },
      {
        label: "現場登録",
        href: "/admin/field",
        icon: MapPinned,
        description: "日曜市の現地で、店舗の情報・掲載許可・写真・位置をスマホで登録する",
      },
      {
        label: "区画の実際の位置",
        href: "/admin/stall-positions",
        icon: Crosshair,
        description: "屋台が実際に立つ位置を、航空写真の上で合わせて記録する（3D で使う）",
      },
      {
        label: "ユーザー",
        href: "/admin/users",
        icon: Users,
        description: "アカウントとロールを管理する",
      },
      {
        label: "カテゴリ",
        href: "/admin/categories",
        icon: Tags,
        description: "店舗カテゴリのマスタを管理する",
      },
      {
        label: "市の管理",
        href: "/admin/markets",
        icon: MapPinned,
        description: "市の公開設定や開催曜日を管理する",
      },
      {
        label: "マップの表示範囲",
        href: "/admin/map-view",
        icon: Frame,
        description: "マップをどこまで動かせるかを地図の上で決める",
      },
      {
        label: "イラスト管理",
        href: "/admin/spots",
        icon: MapPin,
        description: "地図の来訪者イラストと、お手洗い・電停などのスポットを管理する",
      },
    ],
  },
  {
    id: "map-edit",
    label: "マップ編集",
    icon: MapIcon,
    access: "admin",
    items: [
      {
        label: "マップ編集",
        href: "/admin/map-edit",
        icon: MapIcon,
        description: "出店場所や道、建物の位置を編集する",
      },
    ],
  },
  {
    id: "insight",
    label: "分析",
    icon: BarChart3,
    access: "admin",
    items: [
      {
        label: "アクセス分析",
        href: "/admin/analytics",
        icon: BarChart3,
        description: "訪問者の推移や人気ページ・人気店舗を見る",
      },
      {
        label: "マップの性能計測",
        href: "/admin/map-perf",
        icon: Gauge,
        description: "店舗データの取得時間とマップの描画性能を計測する",
      },
      {
        label: "コード健康診断",
        href: "/admin/code-health",
        icon: Stethoscope,
        description: "共通化率・コピペ率・デザインルール違反の状態を見る",
      },
      {
        label: "システム状態",
        href: "/admin/status",
        icon: Activity,
        description: "設定・接続・データの新しさ・最近の警告を見る",
      },
      {
        label: "表示速度",
        href: "/admin/web-vitals",
        icon: Timer,
        description: "来訪者の端末で測った表示速度（Web Vitals）をページごとに見る",
      },
    ],
  },
  {
    id: "settings",
    label: "設定",
    icon: Settings,
    access: "admin",
    items: [
      {
        label: "設定",
        href: "/admin/settings",
        icon: Settings,
        description: "公開範囲・機能フラグ・通知メールをまとめて設定する",
      },
      {
        label: "AIの設定",
        href: "/admin/ai-prompts",
        icon: Bot,
        description: "話し方と答え方、場面ごとに使うAIモデルを調整する",
      },
      {
        label: "埋め込み管理",
        href: "/admin/embeddings",
        icon: Database,
        description: "にちよさんの検索データを更新し、実行履歴を確認する",
      },
      {
        label: "監査ログ",
        href: "/admin/audit-logs",
        icon: ScrollText,
        description: "管理操作の履歴をたどる",
      },
    ],
  },
];

/** アイコンだけ使いたい箇所向け（ダッシュボードのカードなど） */
export const ADMIN_NAV_FALLBACK_ICON = ClipboardList;

/** 権限区分を PermissionCheck で解決する */
export function canAccess(access: AdminNavAccess, permissions: PermissionCheck): boolean {
  switch (access) {
    case "admin":
      return permissions.isAdmin;
    case "moderator":
      return permissions.isModerator;
    case "contentModerator":
      return permissions.isAdmin || permissions.canModerateContent;
    default:
      return false;
  }
}

/**
 * 権限に応じて表示できるグループと項目だけを返す。
 * 空になったグループは落とすので、見出しだけが残ることはない。
 */
export function getVisibleAdminNav(permissions: PermissionCheck): AdminNavGroup[] {
  return ADMIN_NAV_GROUPS.filter((group) => canAccess(group.access, permissions))
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccess(item.access ?? group.access, permissions)),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * 今のパスのメインで、サブ一覧を出すべきもの（見られるサブが2件以上）を返す。
 * サブが1件以下のメインは、サブ一覧を出さない（マップ編集など）。
 */
export function getAdminSubPanelGroup(
  pathname: string | null,
  permissions: PermissionCheck
): AdminNavGroup | null {
  const group = getVisibleAdminNav(permissions).find((g) =>
    g.items.some((item) => isAdminNavItemCurrent(item, pathname))
  );
  return group && group.items.length > 1 ? group : null;
}

/** 現在のパスがどの項目に対応するかを判定する（サブパスも含める） */
export function isAdminNavItemActive(href: string, pathname: string | null): boolean {
  if (!pathname) return false;
  if (href === "/admin/dashboard") {
    return pathname === "/admin/dashboard" || pathname === "/admin";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** 項目の中の画面（relatedHrefs）も含めて、現在のパスがその項目かを判定する */
export function isAdminNavItemCurrent(item: AdminNavItem, pathname: string | null): boolean {
  return [item.href, ...(item.relatedHrefs ?? [])].some((href) => isAdminNavItemActive(href, pathname));
}

/** 全項目をフラットに取り出す（検索や導線チェック用） */
export function getAllAdminNavItems(): AdminNavItem[] {
  return ADMIN_NAV_GROUPS.flatMap((group) => group.items);
}

/** ナビから開ける全ページ（項目本体と、項目の中の画面）。導線チェック用 */
export function getAllAdminNavHrefs(): string[] {
  return getAllAdminNavItems().flatMap((item) => [item.href, ...(item.relatedHrefs ?? [])]);
}

/**
 * 今のパスがナビのどのメイン・サブに当たるかを返す（見出しの上の小さな見出しなどに使う）。
 * 権限では絞らない（表示中のページの位置を示すだけのため）。当たらなければ null。
 */
export function findAdminNavContext(
  pathname: string | null
): { group: AdminNavGroup; item: AdminNavItem } | null {
  for (const group of ADMIN_NAV_GROUPS) {
    const item = group.items.find((candidate) => isAdminNavItemCurrent(candidate, pathname));
    if (item) return { group, item };
  }
  return null;
}
