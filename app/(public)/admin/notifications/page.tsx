"use client";

export const dynamic = "force-dynamic";

import { useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/AuthContext";
import { AdminButton, AdminNotice, AdminPage, AdminPanel, EmptyState, adminButtonClass } from "@/components/admin";
import { InboxTabs } from "@/components/admin/InboxTabs";
import { Badge } from "@/components/ui";
import { useAdminNotifications } from "@/lib/hooks/useAdminNotifications";
import { notifyInboxChanged } from "@/lib/hooks/useAdminInboxCounts";
import { ArrowRight, Bell, FileText, Settings, type LucideIcon } from "lucide-react";

/** 通知の種類ごとのアイコン（docs/ADMIN_UI.md：絵文字は使わず lucide） */
const TYPE_ICONS: Record<string, LucideIcon> = {
  new_application: FileText,
  system: Settings,
};

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}

export default function NotificationsPage() {
  const { permissions, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const canAccess = permissions.isAdmin || permissions.canModerateContent;

  const { notifications, unreadCount, markAllRead } = useAdminNotifications(canAccess);

  useEffect(() => {
    if (authLoading) return;
    if (!canAccess) router.push("/");
  }, [authLoading, canAccess, router]);

  // ページを開いたら全既読にする
  const handleMarkAllRead = useCallback(async () => {
    await markAllRead();
    notifyInboxChanged();
  }, [markAllRead]);

  if (authLoading || !canAccess) return null;

  return (
    <AdminPage
      title="通知"
      description="出店申請やことづて報告などの通知を確認します。お知らせを送るのは「お知らせ」から行います。"
      tabs={<InboxTabs />}
    >
      {unreadCount > 0 && (
        <AdminNotice
          tone="info"
          action={
            <AdminButton size="sm" variant="primary" onClick={handleMarkAllRead}>
              すべて既読にする
            </AdminButton>
          }
        >
          未読通知が {unreadCount} 件あります
        </AdminNotice>
      )}

      {notifications.length === 0 ? (
        <EmptyState icon={Bell} title="通知はありません" description="新しい出店申請やことづて報告があるとここに表示されます。" />
      ) : (
        <ul className="space-y-2" aria-label="通知の一覧">
          {notifications.map((n) => {
            const Icon = TYPE_ICONS[n.type] ?? Bell;
            return (
              <AdminPanel
                key={n.id}
                as="li"
                footer={
                  n.link ? (
                    <Link href={n.link} className={adminButtonClass({ size: "sm" })}>
                      詳細を確認
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  ) : undefined
                }
              >
                <div className="flex items-start gap-4">
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-nicchyo-ink/70" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <p className={`text-sm text-nicchyo-ink ${n.is_read ? "font-medium" : "font-bold"}`}>
                        {!n.is_read && (
                          <Badge variant="amber" className="mr-2 align-middle">
                            未読
                          </Badge>
                        )}
                        {n.title}
                      </p>
                      <span className="shrink-0 text-xs text-nicchyo-ink/70">{formatDate(n.created_at)}</span>
                    </div>
                    {n.body && <p className="mt-1 text-sm text-nicchyo-ink/70">{n.body}</p>}
                  </div>
                </div>
              </AdminPanel>
            );
          })}
        </ul>
      )}
    </AdminPage>
  );
}
