"use client";

import { useAuth } from "@/lib/auth/AuthContext";
import { hasShopPermission } from "@/lib/vendor/shopPermissions";
import NextSundayMarket from "@/components/vendor/NextSundayMarket";
import { StallRequest } from "@/components/vendor/StallRequest";
import ClosedDaysCalendar from "@/components/vendor/ClosedDaysCalendar";
import { PageContainer, PageShell, PageTitle, Surface } from "@/components/ui";

export default function MyShopSchedulePage() {
  const { user } = useAuth();

  return (
    <PageShell bottomNav={false}>
      <PageTitle title="休みを登録" />
      <PageContainer className="space-y-4">
        <p className="text-[15px] leading-relaxed text-nicchyo-ink/70">
          日曜市でお休みする日を選ぶと、その場で保存されます。もう一度押すと取り消せます。
          この画面では、出店場所や普段の出店予定は変わりません。
        </p>

        <NextSundayMarket />

        {user?.vendorId ? (
          hasShopPermission(user.shopMembership, "store_edit") ? (
            <><ClosedDaysCalendar key={user.vendorId} vendorId={user.vendorId} variant="full" /><StallRequest key={"size-" + user.vendorId} /></>
          ) : (
            <Surface className="text-nicchyo-ink/70">お休みを登録するには、店舗情報を編集できるメンバーにお願いしてください。</Surface>
          )
        ) : (
          <Surface className="text-nicchyo-ink/55">読み込み中です…</Surface>
        )}
      </PageContainer>
    </PageShell>
  );
}
