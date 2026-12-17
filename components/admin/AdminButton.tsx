import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * 管理画面のボタン（docs/ADMIN_UI.md）。
 *
 * 来訪者向けの Button（シール風の太い輪郭）は、情報が詰まった管理画面で並べると重い。
 * 管理画面ではこちらの平らなボタンだけを使い、色・大きさ・角丸をその場で書かない。
 *
 * どの大きさも高さは指で押せる 44px（min-h-tap）を下回らない。
 */
export type AdminButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerSecondary";
export type AdminButtonSize = "sm" | "md";

type AdminButtonClassOptions = {
  /**
   * primary         … その画面でいちばんしてほしい操作（保存・送信）。1画面に1つ（ダイアログの中は別に1つ。別々に保存するまとまり（AdminSection・見出し付き AdminPanel）が並ぶ画面はまとまりごとに1つ）
   * secondary       … 二番手の操作（キャンセル・下書き保存・行の操作）
   * ghost           … 面を持たない。表の中やアイコンだけの操作
   * danger          … 消す・止めるなど戻せない操作の確定ボタン（確認ダイアログの中）
   * dangerSecondary … 戻せない操作の入り口（一覧の「削除」など）。確認ダイアログを開く側
   */
  variant?: AdminButtonVariant;
  /** sm は文字と左右の余白だけ小さい。高さは変えない */
  size?: AdminButtonSize;
  /** 横幅いっぱい（スマホのフォームの送信など） */
  block?: boolean;
  className?: string;
};

const variantClass: Record<AdminButtonVariant, string> = {
  primary: "bg-nicchyo-ink text-white hover:bg-nicchyo-ink/90",
  secondary: "bg-white text-nicchyo-ink ring-1 ring-inset ring-nicchyo-ink/15 hover:bg-nicchyo-ink/[0.04]",
  ghost: "text-nicchyo-ink/70 hover:bg-nicchyo-ink/[0.06] hover:text-nicchyo-ink",
  danger: "bg-status-critical-fg text-white hover:bg-status-critical-fg/90",
  dangerSecondary:
    "bg-white text-status-critical-fg ring-1 ring-inset ring-status-critical-line hover:bg-status-critical-bg",
};

const sizeClass: Record<AdminButtonSize, string> = {
  sm: "min-h-tap gap-1.5 px-3 text-xs",
  md: "min-h-tap gap-2 px-4 text-sm",
};

/** リンク（next/link・<a>）を管理画面のボタンの見た目にするとき用。クラスを写経しない */
export function adminButtonClass({
  variant = "secondary",
  size = "md",
  block = false,
  className,
}: AdminButtonClassOptions = {}) {
  return cn(
    "inline-flex select-none items-center justify-center whitespace-nowrap rounded-btn font-semibold",
    "transition-colors duration-150 ease-out-soft motion-reduce:transition-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink focus-visible:ring-offset-2",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45",
    variantClass[variant],
    sizeClass[size],
    block && "w-full",
    className
  );
}

export type AdminButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  Omit<AdminButtonClassOptions, "className"> & {
    /**
     * 送信中。押しても何も起きず、回転するアイコンを出す。
     * disabled にはしない（キーボードのフォーカスがボタンから外れないように aria-disabled で止める）
     */
    loading?: boolean;
    /** 送信中だけ差し替える文言（「保存中…」など）。無ければ元の文言のまま */
    loadingText?: React.ReactNode;
    /** 文言の前に置くアイコン（lucide を推奨。h-4 w-4 で描く） */
    icon?: React.ReactNode;
  };

export const AdminButton = React.forwardRef<HTMLButtonElement, AdminButtonProps>(function AdminButton(
  { variant, size, block, loading = false, loadingText, icon, className, disabled, children, type = "button", onClick, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      // eslint-disable-next-line react/button-has-type
      type={loading ? "button" : type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (loading) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={adminButtonClass({ variant, size, block, className })}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        icon
      )}
      {loading && loadingText ? loadingText : children}
      {loading && !loadingText ? <span className="sr-only">（処理中）</span> : null}
    </button>
  );
});
