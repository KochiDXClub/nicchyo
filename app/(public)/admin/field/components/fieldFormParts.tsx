import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { AdminPanel } from "@/components/admin";

// 現場登録の画面（FieldShopEditor とその部品）で共有する、画面の部品（docs/ADMIN_UI.md の管理画面の部品の上に乗る）。

/** 現場登録のひとまとまり（見出し付きの白い面）。中身は縦に並べる */
export function FieldCard({
  title,
  hint,
  actions,
  children,
}: {
  title: string;
  hint?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AdminPanel as="section" title={title} description={hint} actions={actions}>
      <div className="space-y-4">{children}</div>
    </AdminPanel>
  );
}

/**
 * 開くと中身が出る欄（<details>）。見出しの行全体が指で押せる大きさになる。
 * 見出しの文はそのまま <summary> の中に置く（呼び出し側の文言を変えない）
 */
export function FieldDisclosure({
  summary,
  children,
  className,
}: {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details className={["group", className].filter(Boolean).join(" ")}>
      <summary className="flex min-h-tap cursor-pointer list-none items-center gap-2 rounded-btn text-sm font-semibold text-nicchyo-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="h-4 w-4 shrink-0 text-nicchyo-ink/70 transition-transform group-open:rotate-90 motion-reduce:transition-none"
          aria-hidden="true"
        />
        {summary}
      </summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}

/** 文中のリンク（地図を開く・別の管理画面へ移る）。指で押せる高さを持たせる */
export const fieldLinkClass =
  "inline-flex min-h-tap items-center rounded-btn text-sm font-semibold text-nicchyo-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink";

/** 写真の確認・切り取りなど、まとまりの中の一段（白い面の中の薄い面） */
export const fieldInsetClass = "space-y-3 rounded-btn bg-nicchyo-ink/[0.03] p-3";

/** API のエラー応答から、画面に出す文とエラーコードを取り出す */
export async function readError(res: Response, fallback: string): Promise<{ message: string; code?: string }> {
  try {
    const data = (await res.json()) as { error?: string; code?: string };
    return { message: data.error ?? fallback, code: data.code };
  } catch {
    return { message: fallback };
  }
}
