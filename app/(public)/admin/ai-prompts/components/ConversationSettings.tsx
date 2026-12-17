"use client";

/**
 * 相談の会話設定（発話数・返答の長さ・履歴件数）
 *
 * 値だけを編集する画面。項目そのもの（見出し・説明・受け付ける範囲）は
 * DBの台帳（ai_conversation_settings）が持っていて、増やすにはマイグレーションと
 * コードの対応が要る。行を足しても値を読むのはコード側なので、
 * どこからも参照されない行が増えるだけになるため。
 *
 * 範囲はキーごとに違う。値を間違えたときの被害が違うので、
 * 入力欄でも弾き、APIでもDBのCHECK制約でも弾く。
 */

import { useCallback, useEffect, useState } from "react";
import {
  AdminButton,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminNotice,
  AdminPanel,
  AdminSection,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import { showToast } from "@/lib/admin/toast";
import type { AiConversationSettingKey } from "@/lib/ai/conversationSettings";

type SettingItem = {
  key: AiConversationSettingKey;
  label: string;
  description: string;
  value: number;
  minValue: number;
  maxValue: number;
  defaultValue: number;
  savedInDb: boolean;
  updatedAt: string | null;
};

export function ConversationSettings() {
  const [items, setItems] = useState<SettingItem[] | null>(null);
  const [edited, setEdited] = useState<Record<string, number>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/ai-conversation-settings");
      if (!response.ok) {
        setLoadError("会話設定を読み込めませんでした。");
        return;
      }
      const payload = (await response.json()) as { items: SettingItem[] };
      setItems(payload.items);
      setEdited({});
      setLoadError(null);
    } catch {
      setLoadError("会話設定を読み込めませんでした。");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const valueOf = (item: SettingItem) => edited[item.key] ?? item.value;
  const changedKeys = (items ?? []).filter((item) => valueOf(item) !== item.value);

  const handleSave = async () => {
    if (changedKeys.length === 0) return;
    setIsSaving(true);
    try {
      const response = await fetch("/api/admin/ai-conversation-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: Object.fromEntries(changedKeys.map((item) => [item.key, valueOf(item)])),
        }),
      });
      if (!response.ok) {
        // 保存できていないのに「保存しました」と出すと、効かない設定に気づけない
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        showToast.error(payload?.error ?? "保存に失敗しました");
        return;
      }
      showToast.success("会話設定を保存しました");
      await load();
    } catch {
      showToast.error("保存に失敗しました");
    } finally {
      setIsSaving(false);
    }
  };

  const title = "会話の設定";
  const description =
    "発話数・返答の長さ・覚えておく会話の件数。値だけ変えられます。項目を増やすにはコードの対応が要ります。";

  if (loadError) {
    return (
      <AdminSection title={title} description={description}>
        <AdminNotice tone="critical">{loadError}</AdminNotice>
      </AdminSection>
    );
  }

  if (!items) {
    return (
      <AdminSection title={title} description={description}>
        <AdminPanel>
          <AdminLoadingState />
        </AdminPanel>
      </AdminSection>
    );
  }

  const hasInvalid = changedKeys.some((item) => {
    const value = valueOf(item);
    return value < item.minValue || value > item.maxValue;
  });

  return (
    <AdminSection title={title} description={description}>
      <AdminPanel
        padding="none"
        footer={
          <>
            {changedKeys.length > 0 && (
              <AdminButton variant="ghost" onClick={() => setEdited({})}>
                変更を取り消す
              </AdminButton>
            )}
            <AdminButton
              variant="primary"
              onClick={handleSave}
              loading={isSaving}
              disabled={changedKeys.length === 0 || hasInvalid}
            >
              会話設定を保存
            </AdminButton>
          </>
        }
      >
        <ul className="divide-y divide-line">
          {items.map((item) => {
            const current = valueOf(item);
            const isChanged = current !== item.value;
            const isOutOfRange = current < item.minValue || current > item.maxValue;
            return (
              <li key={item.key} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <AdminField
                    className="min-w-0 flex-1"
                    label={item.label}
                    hint={
                      <>
                        {item.description}
                        <span className="mt-0.5 block">
                          {item.minValue}〜{item.maxValue} / 既定 {item.defaultValue}
                        </span>
                      </>
                    }
                    error={
                      isOutOfRange
                        ? `${item.minValue}〜${item.maxValue} の範囲で入れてください`
                        : undefined
                    }
                  >
                    <AdminInput
                      id={`setting-${item.key}`}
                      type="number"
                      inputMode="numeric"
                      min={item.minValue}
                      max={item.maxValue}
                      step={1}
                      value={current}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (!Number.isFinite(next)) return;
                        setEdited((prev) => ({ ...prev, [item.key]: Math.trunc(next) }));
                      }}
                      className="w-28"
                    />
                  </AdminField>
                  {isChanged && !isOutOfRange && <Badge variant="warning">未保存</Badge>}
                </div>
                {!item.savedInDb && (
                  // マイグレーション未適用の環境で「保存しても効かない」に気づけるようにする
                  <AdminNotice tone="warning">
                    この設定はまだDBに行がありません。コード側の既定値で動いています。
                  </AdminNotice>
                )}
              </li>
            );
          })}
        </ul>
      </AdminPanel>
    </AdminSection>
  );
}
