"use client";

import Link from "next/link";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/LocaleContext";

/** 丁目ごとの混み具合を数え始める前に、一度だけ出す案内。閉じるまでこの端末からは何も送らない */
export function ChomePresenceNotice({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <div role="status" className="rounded-card bg-white p-3 text-nicchyo-ink shadow-card ring-1 ring-line">
      <p className="text-sm leading-relaxed">
        {t("混み具合を知るため、開催中は「何丁目のあたりか」だけを自動で送り、件数として数えます。この集計のために緯度・経度を送ることはありません。")}
      </p>
      <div className="mt-2 flex items-center justify-between gap-3">
        <Link
          href="/privacy#analytics-settings"
          className="inline-flex min-h-tap items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          {t("くわしく・止める")}
        </Link>
        <Button type="button" variant="quiet" size="sm" onClick={onClose}>
          {t("わかりました")}
        </Button>
      </div>
    </div>
  );
}
