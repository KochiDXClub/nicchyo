import * as React from "react";
import { cn } from "@/lib/utils/cn";

/**
 * ボタン。
 *
 * 見た目は「いま画面にあるボタン」から採った。いちばん多い主ボタンは
 * 丸（rounded-full）・amber-600・ホバーで一段明るくなる、という形をしている。
 * ホバーで暗くするのは旧世代の名残なので、新しく書くときは明るくする側に揃える。
 *
 * どれを使うかは docs/DESIGN_SYSTEM.md を見る。
 */
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /**
   * primary   … その画面でいちばんしてほしいこと。1画面に1つ
   * ink       … 読み物のページの主ボタン。amber を使うと本文より目立ちすぎる場面用
   * secondary … primary と並べる二番手。amber の縁取り
   * quiet     … 主張させたくない操作（閉じる・あとで・切り替え）
   * ghost     … 面を持たない。アイコンだけのものや、密に並ぶもの
   */
  variant?: "primary" | "ink" | "secondary" | "quiet" | "ghost";
  size?: "sm" | "md" | "lg" | "icon";
  /** pill=丸。soft=角丸12px（フォームの中など、丸くしすぎたくないとき） */
  shape?: "pill" | "soft";
};

const variantClass: Record<NonNullable<ButtonProps["variant"]>, string> = {
  // 実験C: アクセントの緑は primary だけ。1画面に1つ。文字は黒
  primary:   "bg-nicchyo-primary text-nicchyo-ink hover:brightness-95 active:brightness-90",
  ink:       "bg-nicchyo-ink text-white hover:bg-black",
  secondary: "border-2 border-nicchyo-ink bg-white text-nicchyo-ink hover:bg-amber-50",
  quiet:     "border border-line bg-white text-nicchyo-ink hover:bg-amber-50",
  ghost:     "text-nicchyo-ink hover:bg-nicchyo-ink/[0.06]",
};

const sizeClass: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm:   "h-11 min-w-tap gap-1.5 px-4 text-sm",
  md:   "h-12 min-w-tap gap-2 px-6 text-base",
  lg:   "h-14 min-w-tap gap-2 px-8 text-lg",
  icon: "h-11 w-11",
};

/**
 * ボタンのクラスだけが欲しいとき用。
 * next/link や <a> をボタンの見た目にする箇所が多いので、そこで使う。
 * 見た目を合わせるためにクラスを写経しない。
 */
export function buttonClass({
  variant = "primary",
  size = "md",
  shape = "pill",
  className,
}: Pick<ButtonProps, "variant" | "size" | "shape"> & { className?: string } = {}) {
  return cn(
    "inline-flex select-none items-center justify-center font-bold",
    "transition duration-200 ease-out-soft",
    // 押した感触。reduced motion のときは動かさない
    "active:scale-95 motion-reduce:active:scale-100 motion-reduce:transition-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 focus-visible:ring-offset-2",
    "disabled:pointer-events-none disabled:opacity-45",
    shape === "pill" ? "rounded-chip" : "rounded-btn",
    variantClass[variant],
    sizeClass[size],
    className
  );
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, shape, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      // eslint-disable-next-line react/button-has-type
      type={type}
      className={buttonClass({ variant, size, shape, className })}
      {...props}
    />
  )
);

Button.displayName = "Button";

export { Button };
export type { ButtonProps };
