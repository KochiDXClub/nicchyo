import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminServiceClientOrNull } from "@/lib/auth/requireAdminApi";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  FileText,
  MessageSquare,
  MapPin,
  Store,
  Sun,
} from "lucide-react";
import {
  AdminList,
  AdminListItem,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
  EmptyState,
  StatCard,
  adminButtonClass,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import { createClient, createClientWithExtensions } from "@/utils/supabase/server";
import { getRole, isAdmin } from "@/lib/auth/permissions";
import { nextSundayJstString } from "@/lib/time/jstDate";
import { VENDOR_INQUIRY_OPEN_STATUSES } from "@/lib/vendorInquiries/constants";

export const dynamic = "force-dynamic";

type ActivityItem = {
  id: string;
  text: string;
  timestamp: string | null;
};

type VendorActivityRow = {
  id: string;
  shop_name: string | null;
  created_at: string | null;
};

type ContentActivityRow = {
  id: string;
  title: string | null;
  created_at: string | null;
};

type LandmarkActivityRow = {
  key: string;
  name: string | null;
  created_at: string | null;
};

function getDisplayName(user: unknown) {
  if (!user || typeof user !== "object") return "管理者";
  const record = user as { user_metadata?: { name?: string }; email?: string };
  return record.user_metadata?.name ?? record.email ?? "管理者";
}

function formatDateTime(value: string | null) {
  if (!value) return "日時不明";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "日時不明";
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatMonthDay(iso: string) {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric" }).format(date);
}

type TodoItem = {
  key: string;
  label: string;
  count: number;
  href: string;
  icon: typeof AlertTriangle;
  /** 件数ではなく「未設定」のように状態で示す項目のための表示 */
  valueLabel?: string;
};

export default async function AdminDashboardPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const role = getRole(user);

  if (!user || !role) {
    redirect("/login");
  }

  if (!isAdmin(role)) {
    redirect("/");
  }

  const adminReadClient = createAdminServiceClientOrNull();
  // vendor_inquiries は生成済み型に無いので、拡張型のクライアントで読む（認可は上の admin 判定で済み）
  const dataClient = adminReadClient ?? createClientWithExtensions(cookieStore);

  const now = new Date();
  const nextSundayIso = nextSundayJstString(now);

  const [
    vendorsCountResult,
    activeContentsCountResult,
    landmarksCountResult,
    openReportsResult,
    openInquiriesResult,
    openVendorInquiriesResult,
    nextMarketDayResult,
    latestVendorsResult,
    latestContentsResult,
    latestLandmarksResult,
  ] = await Promise.all([
    dataClient.from("vendors").select("*", { count: "exact", head: true }),
    dataClient
      .from("vendor_contents")
      .select("*", { count: "exact", head: true })
      .eq("status", "active")
      .gt("expires_at", now.toISOString()),
    dataClient.from("map_landmarks").select("*", { count: "exact", head: true }),
    dataClient
      .from("reports")
      .select("*", { count: "exact", head: true })
      .in("status", ["open", "in_review"]),
    dataClient
      .from("inquiries")
      .select("*", { count: "exact", head: true })
      .in("status", ["open", "in_progress"]),
    dataClient
      .from("vendor_inquiries")
      .select("*", { count: "exact", head: true })
      .in("status", [...VENDOR_INQUIRY_OPEN_STATUSES]),
    dataClient.from("market_days").select("market_date, status").eq("market_date", nextSundayIso),
    dataClient
      .from("vendors")
      .select("id, shop_name, created_at")
      .order("created_at", { ascending: false })
      .limit(3),
    dataClient
      .from("vendor_contents")
      .select("id, title, created_at")
      .order("created_at", { ascending: false })
      .limit(3),
    dataClient
      .from("map_landmarks")
      .select("key, name, created_at")
      .order("created_at", { ascending: false })
      .limit(2),
  ]);

  // admin_notifications は生成済み型に含まれないため、拡張型（DatabaseWithExtensions）のクライアントで扱う
  const notificationClient = createAdminServiceClientOrNull();
  const unreadNotificationCount = notificationClient
    ? (
        await notificationClient
          .from("admin_notifications")
          .select("*", { count: "exact", head: true })
          .eq("is_read", false)
      ).count ?? 0
    : 0;

  const nextMarketDaySet =
    Array.isArray(nextMarketDayResult.data) && nextMarketDayResult.data.length > 0;

  const todos: TodoItem[] = [
    {
      key: "reports",
      label: "未対応の通報",
      count: openReportsResult.count ?? 0,
      href: "/admin/reports",
      icon: AlertTriangle,
    },
    {
      key: "inquiries",
      label: "未対応の問い合わせ",
      count: openInquiriesResult.count ?? 0,
      href: "/admin/inquiries",
      icon: MessageSquare,
    },
    {
      key: "vendor-inquiries",
      label: "未対応の出店者連絡",
      count: openVendorInquiriesResult.count ?? 0,
      href: "/admin/vendor-inquiries",
      icon: MessageSquare,
    },
    {
      key: "notifications",
      label: "未読の通知",
      count: unreadNotificationCount,
      href: "/admin/notifications",
      icon: Bell,
    },
    {
      key: "market-day",
      label: `${formatMonthDay(nextSundayIso)}（日）の開催ステータス`,
      count: nextMarketDaySet ? 0 : 1,
      valueLabel: nextMarketDaySet ? "設定済み" : "未設定",
      href: "/admin/calendar",
      icon: Sun,
    },
  ];

  const pendingTodos = todos.filter((todo) => todo.count > 0);

  const stats = [
    { title: "登録店舗数", value: vendorsCountResult.count ?? 0, icon: Store },
    { title: "マップ上の建物", value: landmarksCountResult.count ?? 0, icon: MapPin },
    { title: "公開中のお知らせ", value: activeContentsCountResult.count ?? 0, icon: FileText },
  ];

  const latestVendorRows = Array.isArray(latestVendorsResult.data)
    ? (latestVendorsResult.data as VendorActivityRow[])
    : [];
  const latestContentRows = Array.isArray(latestContentsResult.data)
    ? (latestContentsResult.data as ContentActivityRow[])
    : [];
  const latestLandmarkRows = Array.isArray(latestLandmarksResult.data)
    ? (latestLandmarksResult.data as LandmarkActivityRow[])
    : [];

  const recentActivities: ActivityItem[] = [
    ...latestVendorRows.map((row) => ({
      id: `vendor-${row.id}`,
      text: `店舗「${row.shop_name ?? "名称未設定"}」が登録されました`,
      timestamp: row.created_at,
    })),
    ...latestContentRows.map((row) => ({
      id: `content-${row.id}`,
      text: `投稿「${row.title ?? "タイトル未設定"}」が作成されました`,
      timestamp: row.created_at,
    })),
    ...latestLandmarkRows.map((row) => ({
      id: `landmark-${row.key ?? row.name ?? row.created_at ?? "landmark"}`,
      text: `建物オブジェクト「${row.name ?? row.key ?? "名称未設定"}」が追加されました`,
      timestamp: row.created_at,
    })),
  ]
    .sort((a, b) => {
      const aTime = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const bTime = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return bTime - aTime;
    })
    .slice(0, 6);

  return (
    <AdminPage
      title="ダッシュボード"
      description={`${getDisplayName(user)}さん、今日の対応状況です。`}
      width="list"
    >
      {/* 対応が必要なこと：この画面で最初に見せるもの */}
      <AdminSection
        title="対応が必要なこと"
      >
        {pendingTodos.length === 0 ? (
          <AdminNotice tone="success">いま対応が必要な作業はありません。</AdminNotice>
        ) : (
          <AdminPanel padding="none">
            <AdminList>
              {pendingTodos.map((todo) => (
                <AdminListItem
                  key={todo.key}
                  href={todo.href}
                  icon={todo.icon}
                  title={todo.label}
                  trailing={
                    <Badge variant="warning" className="tabular-nums">
                      {todo.valueLabel ?? `${todo.count}件`}
                    </Badge>
                  }
                />
              ))}
            </AdminList>
          </AdminPanel>
        )}
      </AdminSection>

      {/* 全体の規模感。詳しい推移はアナリティクスへ */}
      <AdminSection
        title="いまの登録状況"
        actions={
          <Link href="/admin/analytics" className={adminButtonClass({ variant: "ghost", size: "sm" })}>
            アクセス分析を見る
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {stats.map((stat) => (
            <StatCard key={stat.title} title={stat.title} value={stat.value} icon={stat.icon} />
          ))}
        </div>
      </AdminSection>

      {/* 最近の動き */}
      <AdminSection title="最近の動き">
        <AdminPanel padding="none">
          {recentActivities.length === 0 ? (
            <EmptyState title="表示できる最新の動きはまだありません" />
          ) : (
            <AdminList>
              {recentActivities.map((activity) => (
                <AdminListItem
                  key={activity.id}
                  title={activity.text}
                  meta={formatDateTime(activity.timestamp)}
                />
              ))}
            </AdminList>
          )}
        </AdminPanel>
      </AdminSection>
    </AdminPage>
  );
}
