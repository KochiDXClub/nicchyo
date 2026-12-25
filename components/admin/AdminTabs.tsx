/**
 * 管理画面のタブ
 *
 * 分散していた設定画面を1ページにまとめるための下線タブ。
 * URL の ?tab= と同期させて、特定タブへ直接リンクできるようにする。
 */

"use client";

import React from "react";
import type { AdminPageWidth } from "./adminPageWidth";
import { useAdminPageWidth } from "./AdminPageContext";
import { adminTabClass, adminTabListClass } from "./adminTabStyles";

export interface AdminTab<T extends string> {
  key: T;
  label: string;
  /** 危険な操作など、注意を促したいタブに付ける */
  tone?: "default" | "danger";
}

export function AdminTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel = "設定カテゴリ",
  width,
}: {
  tabs: readonly AdminTab<T>[];
  value: T;
  onChange: (next: T) => void;
  /** タブ全体の読み上げ名。設定画面以外で使うときは、その画面に合わせる */
  ariaLabel?: string;
  /** 本文の幅。AdminPage の中では自動でそろうので渡さない */
  width?: AdminPageWidth;
}) {
  const resolvedWidth = useAdminPageWidth(width);
  const buttonsRef = React.useRef<(HTMLButtonElement | null)[]>([]);

  // タブの決まりどおり、Tab キーでは選ばれたタブだけに止まり、左右・Home・End で移る
  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const next =
      event.key === "ArrowRight"
        ? (index === last ? 0 : index + 1)
        : event.key === "ArrowLeft"
          ? (index === 0 ? last : index - 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onChange(tabs[next].key);
    buttonsRef.current[next]?.focus();
  };

  return (
    <div className="border-b border-line bg-white">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={adminTabListClass(resolvedWidth)}
      >
        {tabs.map((tab, index) => {
          const isActive = tab.key === value;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                buttonsRef.current[index] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onChange(tab.key)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={adminTabClass(isActive, tab.tone)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
