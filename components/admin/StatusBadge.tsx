import React from "react";
import { Badge, type BadgeProps } from "@/components/ui";

type Status =
  | "active"
  | "pending"
  | "suspended"
  | "rejected"
  | "approved"
  | "reported"
  | "published"
  | "flagged"
  | "hidden"
  | "deleted";

interface StatusBadgeProps {
  status: Status;
  customLabel?: string;
}

/**
 * 管理画面の状態の札。色は良否の3段（good / warning / critical）と neutral だけを使う
 * （docs/ADMIN_UI.md）。以前は濃い塗り（green-700 など）と絵文字で、行ごとに目立ちすぎていた。
 */
const statusConfig: Record<Status, { label: string; variant: NonNullable<BadgeProps["variant"]> }> = {
  active: { label: "稼働中", variant: "good" },
  approved: { label: "承認済み", variant: "good" },
  published: { label: "公開中", variant: "good" },
  pending: { label: "承認待ち", variant: "warning" },
  hidden: { label: "非公開", variant: "warning" },
  reported: { label: "報告あり", variant: "warning" },
  suspended: { label: "停止中", variant: "critical" },
  rejected: { label: "却下", variant: "critical" },
  flagged: { label: "要確認", variant: "critical" },
  deleted: { label: "削除済み", variant: "neutral" },
};

export const StatusBadge = React.memo(function StatusBadge({ status, customLabel }: StatusBadgeProps) {
  const config = statusConfig[status] ?? { label: status, variant: "neutral" as const };
  const label = customLabel || config.label;
  return <Badge variant={config.variant}>{label}</Badge>;
});
