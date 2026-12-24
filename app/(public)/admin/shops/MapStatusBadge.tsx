import { Badge } from "@/components/ui";
import type { ShopMapStatus } from "@/lib/admin/shopMapStatus";

/** 公開マップに出ているか。掲載許可（許可済み）とは別なので、出ていないときは理由も並べる */
export function MapStatusBadge({ status }: { status: ShopMapStatus }) {
  if (!status) return <Badge variant="neutral">地図 確認できません</Badge>;
  if (status.shown) return <Badge variant="good">地図 表示中</Badge>;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Badge variant="warning">地図 表示なし</Badge>
      <span className="text-xs text-nicchyo-ink/70">{status.reason}</span>
    </span>
  );
}
