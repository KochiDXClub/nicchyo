import type { Metadata } from "next";
import Link from "next/link";
import { AdminPanel, adminButtonClass } from "@/components/admin";
import { ConsolePageFrame } from "@/components/admin/ConsolePageFrame";
import { CityMarketDays } from "./CityMarketDays";
import { CitySummary } from "./CitySummary";
import { CityVendorIntention } from "./CityVendorIntention";

export const metadata: Metadata = {
  title: "高知市のページ",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** 高知市（市役所）向けのトップ。開催ステータスの更新と、利用状況・日曜市の記録の閲覧 */
export default function CityPage() {
  return (
    <ConsolePageFrame
      eyebrow="高知市"
      title="日曜市の業務"
      description="開催状況の更新、お知らせの発信、日曜市の記録を確認できます。"
      width="wide"
    >
      <AdminPanel>
        <nav aria-label="日曜市の業務へのショートカット" className="flex flex-wrap gap-2">
          <a href="#status" className={adminButtonClass({ variant: "primary" })}>開催状況を更新</a>
          <Link href="/city/outbox" className={adminButtonClass()}>お知らせを出す</Link>
          <a href="#intention" className={adminButtonClass()}>出店意向の集計</a>
          <a href="#summary" className={adminButtonClass()}>利用状況とCSV</a>
        </nav>
      </AdminPanel>
      <CityMarketDays />
      <CityVendorIntention />
      <CitySummary />
    </ConsolePageFrame>
  );
}
