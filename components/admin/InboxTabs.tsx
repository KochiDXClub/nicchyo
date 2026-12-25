"use client";

/**
 * 受信トレイの中のタブ（通知・通報・問い合わせ・出店者連絡）。
 * 届いたものをまとめて「受信トレイ」として扱い、種類で切り替える。ページ（URL）はそれぞれ別なので、
 * ブックマークやダッシュボードからのリンクはそのまま使える。権限のないタブは出さない。
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { useAdminInboxCounts } from "@/lib/hooks/useAdminInboxCounts";
import type { InboxCounts } from "@/app/api/admin/inbox-counts/route";
import { CountBadge } from "./CountBadge";
import type { AdminPageWidth } from "./adminPageWidth";
import { useAdminPageWidth } from "./AdminPageContext";
import { adminTabClass, adminTabListClass } from "./adminTabStyles";

type InboxTab = { href: string; label: string; countKey: keyof InboxCounts; visible: (p: ReturnType<typeof useAuth>["permissions"]) => boolean };

export const INBOX_TABS: readonly InboxTab[] = [
  { href: "/admin/notifications", label: "通知", countKey: "notifications", visible: (p) => p.isAdmin || p.canModerateContent },
  { href: "/admin/reports", label: "通報", countKey: "reports", visible: (p) => p.isModerator },
  { href: "/admin/inquiries", label: "問い合わせ", countKey: "inquiries", visible: (p) => p.isAdmin || p.canModerateContent },
  // 出店者からの連絡（vendor_inquiries）。API は moderator 以上なので、タブも同じ権限で出す
  { href: "/admin/vendor-inquiries", label: "出店者連絡", countKey: "vendorInquiries", visible: (p) => p.isModerator },
];

/** AdminPage の中では本文の幅に自動でそろう。width は AdminPage の外で使うときだけ渡す */
export function InboxTabs({ width }: { width?: AdminPageWidth } = {}) {
  const resolvedWidth = useAdminPageWidth(width);
  const pathname = usePathname();
  const { permissions } = useAuth();
  const tabs = INBOX_TABS.filter((tab) => tab.visible(permissions));
  // 新着（未読の通知・未対応の通報・未対応の問い合わせ）を、タブごとに赤い数字で示す
  const { counts } = useAdminInboxCounts(permissions.isAdmin || permissions.canModerateContent);

  return (
    <nav aria-label="受信トレイの種類" className="border-b border-line bg-white">
      <div className={adminTabListClass(resolvedWidth)}>
        {tabs.map((tab) => {
          const isActive = pathname === tab.href || pathname?.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={adminTabClass(Boolean(isActive))}
            >
              {tab.label}
              <CountBadge count={counts[tab.countKey]} label={tab.label} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
