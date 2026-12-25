import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export type AdminNoticeTone = "neutral" | "info" | "success" | "warning" | "critical";

const toneClass: Record<AdminNoticeTone, string> = {
  neutral: "bg-nicchyo-ink/[0.03] text-nicchyo-ink/80 ring-line",
  info: "bg-info-bg text-info-fg ring-info-line",
  success: "bg-status-good-bg text-status-good-fg ring-status-good-line",
  warning: "bg-status-warning-bg text-status-warning-fg ring-status-warning-line",
  critical: "bg-status-critical-bg text-status-critical-fg ring-status-critical-line",
};

const toneIcon: Record<AdminNoticeTone, typeof Info> = {
  neutral: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  critical: XCircle,
};

type AdminNoticeProps = {
  /**
   * neutral  … 補足（「保存すると公開版に反映されます」など）
   * info     … 知っておいてほしいこと
   * success  … 済んだこと・問題がないこと
   * warning  … 気をつけてほしいこと・未設定
   * critical … 失敗・読み込めなかった・戻せない操作の前の警告
   */
  tone?: AdminNoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  /**
   * 読み上げで知らせるか。画面を開いたときからある補足には付けない（毎回読み上げられてうるさい）。
   * 操作の結果として出す帯にだけ付ける。polite は区切りで読む、assertive は割り込む（失敗だけ）
   */
  announce?: "polite" | "assertive";
  /** 右（スマホでは下）に置く操作（「もう一度読み込む」など） */
  action?: ReactNode;
  className?: string;
};

/**
 * 画面の中のお知らせ枠（docs/ADMIN_UI.md）。成功・失敗・注意の帯を、色の組み合わせを書かずに出す。
 * 読み上げで知らせるのは announce を渡したときだけ（polite → role="status"、assertive → role="alert"）。
 */
export function AdminNotice({ tone = "neutral", title, children, announce, action, className }: AdminNoticeProps) {
  const Icon = toneIcon[tone];
  return (
    <div
      role={announce === "assertive" ? "alert" : announce === "polite" ? "status" : undefined}
      className={cn("flex flex-wrap items-start gap-x-3 gap-y-2 rounded-btn px-4 py-3 ring-1 ring-inset", toneClass[tone], className)}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && "mt-0.5", "[&_a]:underline")}>{children}</div> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}
