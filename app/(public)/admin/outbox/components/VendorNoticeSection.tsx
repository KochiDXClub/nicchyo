"use client";

import { useCallback, useEffect, useState } from "react";
import { Send, Undo2 } from "lucide-react";
import {
  AdminButton,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminList,
  AdminListItem,
  AdminLoadingState,
  AdminPanel,
  AdminSection,
  AdminTextarea,
  EmptyState,
  adminChipClass,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { showToast } from "@/lib/admin/toast";
import {
  NOTICE_BODY_MAX,
  NOTICE_SENDER_LABELS,
  NOTICE_SENDERS,
  NOTICE_TITLE_MAX,
  type Notice,
  type NoticeSender,
} from "@/lib/vendor/notices";

type AdminNotice = Notice & { readCount: number };

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso)
  );
}

async function readError(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  return data?.error ?? fallback;
}

/**
 * 出店者へのお知らせ。出店者ページ（連絡）に届き、出店者が「確認しました」を押すと数が増える。
 * メールと違ってアドレスの無い出店者にも届く。
 */
export function VendorNoticeSection({
  apiBase = "/api/admin",
  fixedSender,
}: {
  /** 読み書きする API の入口。高知市のページでは "/api/city" */
  apiBase?: string;
  /** 差出人を固定するとき（高知市のページは「高知市から」）。選択欄は出さない */
  fixedSender?: NoticeSender;
}) {
  const [notices, setNotices] = useState<AdminNotice[] | null>(null);
  const [sender, setSender] = useState<NoticeSender>(fixedSender ?? "city");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [important, setImportant] = useState(false);
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`${apiBase}/vendor-notices`);
    if (!res.ok) {
      showToast.error(await readError(res, "お知らせを読み込めませんでした"));
      setNotices([]);
      return;
    }
    const data = (await res.json()) as { notices: AdminNotice[] };
    setNotices(data.notices);
  }, [apiBase]);

  useEffect(() => {
    void load();
  }, [load]);

  const post = async () => {
    if (!title.trim() || !body.trim()) {
      showToast.error("見出しと本文を入れてください");
      return;
    }
    if (!window.confirm(`「${NOTICE_SENDER_LABELS[sender]}」として全出店者に出します。よろしいですか？`)) return;

    setPosting(true);
    try {
      const res = await fetch(`${apiBase}/vendor-notices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender, title, body, important }),
      });
      if (!res.ok) {
        showToast.error(await readError(res, "出せませんでした"));
        return;
      }
      const data = (await res.json()) as { notice: AdminNotice };
      setNotices((prev) => [data.notice, ...(prev ?? [])]);
      setTitle("");
      setBody("");
      setImportant(false);
      showToast.success("出店者にお知らせを出しました");
    } catch {
      showToast.error("通信エラーが発生しました");
    } finally {
      setPosting(false);
    }
  };

  const withdraw = async (notice: AdminNotice) => {
    if (!window.confirm(`「${notice.title}」を取り下げます。出店者の画面から消えます。よろしいですか？`)) return;
    const res = await fetch(`${apiBase}/vendor-notices/${notice.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      showToast.error(res ? await readError(res, "取り下げられませんでした") : "通信エラーが発生しました");
      return;
    }
    setNotices((prev) => prev?.filter((n) => n.id !== notice.id) ?? null);
    showToast.success("取り下げました");
  };

  return (
    <AdminSection
      title="出店者へのお知らせ"
      description="全出店者の「連絡」画面に届き、出店者ページでも知らせます。出店者が「確認しました」を押すと数が増えます。"
    >
      <AdminPanel
        footer={
          <AdminButton
            variant="primary"
            loading={posting}
            loadingText="出しています..."
            icon={<Send className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void post()}
          >
            全出店者に出す
          </AdminButton>
        }
      >
        <div className="space-y-4">
          {fixedSender ? (
            <p className="text-sm text-nicchyo-ink">
              差出人：<strong>{NOTICE_SENDER_LABELS[fixedSender]}</strong>
            </p>
          ) : (
            <fieldset>
              <legend className="mb-1.5 text-xs font-semibold text-nicchyo-ink/80">差出人</legend>
              <div className="flex flex-wrap gap-2">
                {NOTICE_SENDERS.map((value) => (
                  <label key={value} className="cursor-pointer">
                    <input
                      type="radio"
                      name="noticeSender"
                      value={value}
                      checked={sender === value}
                      onChange={() => setSender(value)}
                      className="peer sr-only"
                    />
                    <span
                      className={cn(
                        adminChipClass({ active: sender === value }),
                        "peer-focus-visible:ring-2 peer-focus-visible:ring-nicchyo-ink peer-focus-visible:ring-offset-2"
                      )}
                    >
                      {NOTICE_SENDER_LABELS[value]}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <AdminField label="見出し">
            <AdminInput
              id="noticeTitle"
              type="text"
              value={title}
              maxLength={NOTICE_TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例：10月12日は区画の配置が変わります"
            />
          </AdminField>
          <AdminField label="本文">
            <AdminTextarea
              id="noticeBody"
              value={body}
              maxLength={NOTICE_BODY_MAX}
              onChange={(e) => setBody(e.target.value)}
              rows={6}
            />
          </AdminField>
          <AdminCheckbox
            checked={important}
            onChange={(e) => setImportant(e.target.checked)}
            label="大事なお知らせ（開催中止・区画の変更など。出店者ページで目立たせます）"
          />
        </div>
      </AdminPanel>

      <AdminPanel title="出したお知らせ" padding="none">
        {notices === null ? (
          <AdminLoadingState />
        ) : notices.length === 0 ? (
          <EmptyState title="まだありません" />
        ) : (
          <AdminList label="出したお知らせ">
            {notices.map((notice) => (
              <AdminListItem
                key={notice.id}
                title={
                  <span className="flex flex-wrap items-center gap-2 font-bold">
                    {notice.important && <Badge variant="critical">大事</Badge>}
                    {notice.title}
                  </span>
                }
                meta={`${NOTICE_SENDER_LABELS[notice.sender]}・${formatDate(notice.createdAt)}・確認 ${notice.readCount} 店`}
                trailing={
                  <AdminButton
                    variant="dangerSecondary"
                    size="sm"
                    icon={<Undo2 className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void withdraw(notice)}
                  >
                    取り下げる
                  </AdminButton>
                }
              />
            ))}
          </AdminList>
        )}
      </AdminPanel>
    </AdminSection>
  );
}
