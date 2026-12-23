import { Badge } from "@/components/ui";
import { LISTING_STATUS_LABELS, type ListingStatus } from "@/lib/admin/shopEdit";

const VARIANT: Record<ListingStatus, "good" | "warning" | "critical"> = {
  allowed: "good",
  pending: "warning",
  declined: "critical",
};

/** 掲載許可の状態。「許可済み」以外は来訪者に表示されないことが一覧で分かるようにする */
export function ListingStatusBadge({ status }: { status: ListingStatus }) {
  return <Badge variant={VARIANT[status]}>掲載 {LISTING_STATUS_LABELS[status]}</Badge>;
}
