"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Download } from "lucide-react";
import { AdminButton } from "./AdminButton";

/** 一覧の CSV / JSON 出力ボタン（ページ見出しの actions に置く） */
export function ExportActions({
  onCsv,
  onJson,
  loading = false,
  compact = false,
}: {
  onCsv: () => void;
  onJson: () => void;
  loading?: boolean;
  /** 操作の多い見出しでは、出力形式を1つのメニューにまとめる */
  compact?: boolean;
}) {
  if (compact) {
    return (
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <AdminButton
            variant="secondary"
            disabled={loading}
            className="shrink-0"
            icon={<Download className="h-4 w-4" aria-hidden="true" />}
          >
            {loading ? "出力中…" : "出力"}
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </AdminButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={8} collisionPadding={16} className="z-[10020] min-w-44 rounded-panel bg-white p-2 shadow-float ring-1 ring-line">
            {[{ label: "CSV出力", onSelect: onCsv }, { label: "JSON出力", onSelect: onJson }].map((item) => (
              <DropdownMenu.Item key={item.label} onSelect={item.onSelect} className="flex min-h-11 cursor-pointer items-center rounded-btn px-3 text-sm text-nicchyo-ink outline-none data-[highlighted]:bg-nicchyo-base">
                {item.label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    );
  }
  return (
    <>
      <AdminButton variant="secondary" size="sm" onClick={onCsv} disabled={loading} aria-label="CSVファイルをエクスポート">
        CSV出力
      </AdminButton>
      <AdminButton variant="secondary" size="sm" onClick={onJson} disabled={loading} aria-label="JSONファイルをエクスポート">
        JSON出力
      </AdminButton>
    </>
  );
}
