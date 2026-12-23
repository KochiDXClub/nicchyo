import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  ADMIN_NAV_GROUPS,
  findAdminNavContext,
  getAdminSubPanelGroup,
  getAllAdminNavHrefs,
  getAllAdminNavItems,
  getVisibleAdminNav,
  isAdminNavItemActive,
  isAdminNavItemCurrent,
} from "./adminNav";
import type { PermissionCheck } from "@/lib/auth/types";

const ADMIN_PAGES_DIR = path.join(process.cwd(), "app", "(public)", "admin");

/**
 * ナビに載せない管理ページ。
 * 旧URLのリダイレクトなど、意図して導線を持たないものだけをここに書く。
 * 新しい管理ページを追加したのにナビへ載せ忘れると、このテストが落ちる。
 */
const PATHS_INTENTIONALLY_NOT_IN_NAV = new Set([
  "/admin", // /admin/dashboard へのリダイレクト
  "/admin/page-visibility", // 設定の「公開範囲」タブへ統合済み
]);

/** app/(public)/admin 配下の page.tsx から実在するルートを列挙する */
function listAdminRoutes(dir: string, prefix = "/admin"): string[] {
  const routes: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      // [date] のような動的セグメントは親ページから辿るのでナビ対象外
      if (entry.name.startsWith("[") || entry.name === "components") continue;
      routes.push(...listAdminRoutes(path.join(dir, entry.name), `${prefix}/${entry.name}`));
    } else if (entry.name === "page.tsx") {
      routes.push(prefix);
    }
  }
  return routes;
}

const adminPermissions: PermissionCheck = {
  isAdmin: true,
  isModerator: true,
  canModerateContent: true,
} as PermissionCheck;

const moderatorPermissions: PermissionCheck = {
  isAdmin: false,
  isModerator: true,
  canModerateContent: true,
} as PermissionCheck;

describe("adminNav", () => {
  it("href が重複していない", () => {
    const hrefs = getAllAdminNavItems().map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("すべての項目が /admin 配下を指している", () => {
    for (const item of getAllAdminNavItems()) {
      expect(item.href.startsWith("/admin/")).toBe(true);
    }
  });

  it("すべての項目に一行説明がある", () => {
    for (const item of getAllAdminNavItems()) {
      expect(item.description.length).toBeGreaterThan(0);
    }
  });

  it("実在する管理ページはすべてナビに載っている", () => {
    const routes = listAdminRoutes(ADMIN_PAGES_DIR).filter(
      (route) => !PATHS_INTENTIONALLY_NOT_IN_NAV.has(route)
    );
    // 項目の中のタブで開く画面（受信トレイの通報・問い合わせ）も、ナビから開けるものとして数える
    const navHrefs = new Set(getAllAdminNavHrefs());
    const missing = routes.filter((route) => !navHrefs.has(route));
    expect(missing).toEqual([]);
  });

  it("ナビの項目はすべて実在するページを指している", () => {
    const routes = new Set(listAdminRoutes(ADMIN_PAGES_DIR));
    const dangling = getAllAdminNavHrefs().filter((href) => !routes.has(href));
    expect(dangling).toEqual([]);
  });

  it("管理者にはすべてのグループが見える", () => {
    expect(getVisibleAdminNav(adminPermissions)).toHaveLength(ADMIN_NAV_GROUPS.length);
  });

  it("モデレーターには担当グループだけが見える", () => {
    const groups = getVisibleAdminNav(moderatorPermissions);
    expect(groups.map((group) => group.id)).toEqual(["home"]);
    // 空のグループが見出しだけ残らない
    for (const group of groups) {
      expect(group.items.length).toBeGreaterThan(0);
    }
  });

  it("ダッシュボードは /admin でも選択状態になる", () => {
    expect(isAdminNavItemActive("/admin/dashboard", "/admin")).toBe(true);
    expect(isAdminNavItemActive("/admin/dashboard", "/admin/dashboard")).toBe(true);
    expect(isAdminNavItemActive("/admin/dashboard", "/admin/settings")).toBe(false);
  });

  it("受信トレイ・お知らせ・投稿の確認は、ホームのサブにある（送信のお知らせは管理者だけ）", () => {
    const home = ADMIN_NAV_GROUPS.find((group) => group.id === "home")!;
    expect(home.items.map((item) => item.label)).toEqual([
      "ダッシュボード",
      "日曜市カレンダー",
      "出店予定管理",
      "出店意向調査",
      "受信トレイ",
      "お知らせ",
      "投稿の確認",
    ]);
    const inbox = home.items.find((item) => item.label === "受信トレイ")!;
    expect(inbox.relatedHrefs).toEqual(["/admin/reports", "/admin/inquiries", "/admin/vendor-inquiries"]);
    // 送信（お知らせ）は管理者だけ
    expect(getVisibleAdminNav(moderatorPermissions)[0].items.map((i) => i.label)).toEqual([
      "ダッシュボード",
      "受信トレイ",
      "投稿の確認",
    ]);
  });

  it("市の管理はデータ管理のサブにある", () => {
    const data = ADMIN_NAV_GROUPS.find((group) => group.id === "data")!;
    expect(data.items.map((item) => item.href)).toContain("/admin/markets");
  });

  it("サブが2件以上のメインだけ、サブ一覧を出す（マップ編集は出さない）", () => {
    expect(getAdminSubPanelGroup("/admin/reports", adminPermissions)?.id).toBe("home");
    expect(getAdminSubPanelGroup("/admin/analytics", adminPermissions)?.id).toBe("insight");
    expect(getAdminSubPanelGroup("/admin/map-edit", adminPermissions)).toBeNull();
    // モデレーターからは見えないメインのサブは出ない
    expect(getAdminSubPanelGroup("/admin/settings", moderatorPermissions)).toBeNull();
  });

  it("受信トレイの中の通報・問い合わせでも、サイドバーでは受信トレイが選択状態になる", () => {
    const inboxItem = getAllAdminNavItems().find((item) => item.label === "受信トレイ")!;
    for (const path of ["/admin/notifications", "/admin/reports", "/admin/inquiries", "/admin/vendor-inquiries"]) {
      expect(isAdminNavItemCurrent(inboxItem, path), path).toBe(true);
    }
    expect(isAdminNavItemCurrent(inboxItem, "/admin/outbox")).toBe(false);
    expect(isAdminNavItemCurrent(inboxItem, "/admin/audit-logs")).toBe(false);
  });

  it("サブパスでも親項目が選択状態になる", () => {
    expect(isAdminNavItemActive("/admin/shops", "/admin/shops/12")).toBe(true);
    // 前方一致だけで誤判定しない
    expect(isAdminNavItemActive("/admin/field", "/admin/field-notes")).toBe(false);
  });

  it("findAdminNavContext: 今のパスのメインとサブを返す（中の画面・詳細ページも含む）", () => {
    expect(findAdminNavContext("/admin/reports")?.item.href).toBe("/admin/notifications");
    expect(findAdminNavContext("/admin/reports")?.group.label).toBe("ホーム");
    expect(findAdminNavContext("/admin/shops/12")?.item.href).toBe("/admin/shops");
    expect(findAdminNavContext("/admin/shops/12")?.group.id).toBe("data");
    expect(findAdminNavContext("/admin/unknown")).toBeNull();
    expect(findAdminNavContext(null)).toBeNull();
  });
});
