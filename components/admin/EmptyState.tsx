import React from "react";
import { Inbox, type LucideIcon } from "lucide-react";
import { EmptyState as BaseEmptyState } from "@/components/ui";
import { AdminButton } from "./AdminButton";

/**
 * 管理画面の空状態。
 *
 * 中身は共通の EmptyState（components/ui/empty-state.tsx）。
 * 図は lucide のアイコン（既定は受信箱）。呼び出し側の action: {label, onClick} はそのまま受け取る。
 * 管理画面は情報量が多いので tone は neutral、ボタンは管理画面のボタン（AdminButton）。
 */
interface EmptyStateProps {
  /** lucide のアイコン。絵文字の文字列も互換のため受け取るが、新しく書くときは lucide を渡す */
  icon?: LucideIcon | string;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export const EmptyState = React.memo(function EmptyState({ icon = Inbox, title, description, action }: EmptyStateProps) {
  return (
    <BaseEmptyState
      icon={icon}
      title={title}
      description={description}
      tone="neutral"
      bordered={false}
      action={
        action ? (
          <AdminButton variant="primary" onClick={action.onClick}>
            {action.label}
          </AdminButton>
        ) : undefined
      }
    />
  );
});
