"use client";

import { useCallback, useState } from "react";
import { Send } from "lucide-react";
import {
  AdminButton,
  AdminField,
  AdminInput,
  AdminPanel,
  AdminSection,
  AdminSelect,
  AdminTextarea,
  FilterChip,
  adminChipRowClass,
} from "@/components/admin";
import { showToast } from "@/lib/admin/toast";
import { BROADCAST_TEMPLATES } from "@/lib/email/broadcastTemplates";

type RecipientMode = "all" | "vendor" | "general_user" | "moderator" | "custom";

const RECIPIENT_MODE_LABELS: Record<RecipientMode, string> = {
  all: "全員",
  vendor: "出店者のみ",
  general_user: "一般ユーザーのみ",
  moderator: "モデレーターのみ",
  custom: "個別指定",
};

export function BroadcastEmailSection() {
  const [recipientMode, setRecipientMode] = useState<RecipientMode>("all");
  const [customEmailsText, setCustomEmailsText] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const applyTemplate = useCallback((templateId: string) => {
    const template = BROADCAST_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;
    setSelectedTemplateId(template.id);
    setSubject(template.subject);
    setBody(template.body);
  }, []);

  const handleBlank = useCallback(() => {
    setSelectedTemplateId(null);
    setSubject("");
    setBody("");
  }, []);

  const handleSend = useCallback(async () => {
    if (!subject.trim() || !body.trim()) {
      showToast.error("件名と本文を入力してください");
      return;
    }

    const customEmails =
      recipientMode === "custom"
        ? customEmailsText
            .split(/[,\n]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    if (recipientMode === "custom" && (!customEmails || customEmails.length === 0)) {
      showToast.error("送信先メールアドレスを入力してください");
      return;
    }

    const targetLabel =
      recipientMode === "custom"
        ? `指定した${customEmails?.length ?? 0}件`
        : RECIPIENT_MODE_LABELS[recipientMode];
    if (!window.confirm(`${targetLabel}へメールを送信します。よろしいですか？`)) {
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch("/api/admin/notifications/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientMode, customEmails, subject, body }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        sentCount?: number;
        failedCount?: number;
        totalCount?: number;
        skipped?: boolean;
      };
      if (!res.ok || !data.ok) {
        showToast.error(data.error ?? "送信に失敗しました");
        return;
      }
      if (data.skipped) {
        showToast.success(`メール送信サービス未設定のため送信をスキップしました（対象${data.totalCount}件）`);
      } else if (data.failedCount && data.failedCount > 0) {
        showToast.error(`${data.sentCount}件送信、${data.failedCount}件失敗しました`);
      } else {
        showToast.success(`${data.sentCount}件へ送信しました`);
      }
    } catch {
      showToast.error("通信エラーが発生しました");
    } finally {
      setIsSending(false);
    }
  }, [recipientMode, customEmailsText, subject, body]);

  return (
    <AdminSection title="メールを送る" description="登録ユーザーのメールアドレス宛にお知らせメールを送信します。">
      <AdminPanel
        footer={
          <AdminButton
            variant="primary"
            loading={isSending}
            loadingText="送信中..."
            icon={<Send className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void handleSend()}
          >
            送信する
          </AdminButton>
        }
      >
        <div className="space-y-4">
          {/* テンプレート選択 */}
          <div>
            <p id="broadcastTemplateLabel" className="mb-1.5 text-xs font-semibold text-nicchyo-ink/80">
              テンプレート
            </p>
            <div role="group" aria-labelledby="broadcastTemplateLabel" className={adminChipRowClass}>
              {BROADCAST_TEMPLATES.map((t) => (
                <FilterChip key={t.id} size="sm" active={selectedTemplateId === t.id} onClick={() => applyTemplate(t.id)}>
                  {t.label}
                </FilterChip>
              ))}
              <FilterChip size="sm" active={selectedTemplateId === null} onClick={handleBlank}>
                白紙から作成
              </FilterChip>
            </div>
          </div>

          {/* 送信対象 */}
          <AdminField label="送信対象">
            <AdminSelect
              id="recipientMode"
              className="sm:w-64"
              value={recipientMode}
              onChange={(e) => setRecipientMode(e.target.value as RecipientMode)}
            >
              {(Object.keys(RECIPIENT_MODE_LABELS) as RecipientMode[]).map((mode) => (
                <option key={mode} value={mode}>
                  {RECIPIENT_MODE_LABELS[mode]}
                </option>
              ))}
            </AdminSelect>
          </AdminField>
          {recipientMode === "custom" && (
            <AdminField label="送信先メールアドレス" hint="カンマまたは改行で区切ります。">
              <AdminTextarea
                value={customEmailsText}
                onChange={(e) => setCustomEmailsText(e.target.value)}
                placeholder="メールアドレスをカンマまたは改行区切りで入力"
                rows={3}
              />
            </AdminField>
          )}

          {/* 件名・本文 */}
          <AdminField label="件名">
            <AdminInput id="broadcastSubject" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </AdminField>
          <AdminField label="本文">
            <AdminTextarea id="broadcastBody" value={body} onChange={(e) => setBody(e.target.value)} rows={8} />
          </AdminField>
        </div>
      </AdminPanel>
    </AdminSection>
  );
}
