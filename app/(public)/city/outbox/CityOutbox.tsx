"use client";

import { useState } from "react";
import { ConsolePageFrame } from "@/components/admin/ConsolePageFrame";
import { AdminTabs, type AdminTab } from "@/components/admin/AdminTabs";
import { SiteAnnouncementSection } from "@/app/(public)/admin/outbox/components/SiteAnnouncementSection";
import { OccurrenceNoticeSection } from "@/app/(public)/admin/outbox/components/OccurrenceNoticeSection";
import { VendorNoticeSection } from "@/app/(public)/admin/outbox/components/VendorNoticeSection";

type TabKey = "occurrence" | "site" | "vendor";

const TABS: readonly AdminTab<TabKey>[] = [
  { key: "occurrence", label: "開催回のお知らせ" },
  { key: "site", label: "サイト全体" },
  { key: "vendor", label: "出店者へのお知らせ" },
];

/**
 * 運営の /admin/outbox と同じ部品・同じ操作で、読み書きする API だけが /api/city/*。
 * 高知市は、メール配信は使えない。出店者へのお知らせは、差出人が「高知市から」に固定される。
 */
export function CityOutbox() {
  const [tab, setTab] = useState<TabKey>("occurrence");

  return (
    <ConsolePageFrame
      eyebrow="高知市"
      title="お知らせを出す"
      description="開催回へのお知らせと、開催日を指定しないお知らせを分けて投稿できます。"
      width="form"
      tabs={<AdminTabs tabs={TABS} value={tab} onChange={setTab} ariaLabel="お知らせの送り先" />}
    >
      {tab === "occurrence" && <OccurrenceNoticeSection />}
      {tab === "site" && <SiteAnnouncementSection apiBase="/api/city" />}
      {tab === "vendor" && <VendorNoticeSection apiBase="/api/city" fixedSender="city" />}
    </ConsolePageFrame>
  );
}
