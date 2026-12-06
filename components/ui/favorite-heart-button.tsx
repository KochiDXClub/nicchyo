import type { ButtonHTMLAttributes } from "react";
import { SymbolHeart } from "./symbols";

export type FavoriteHeartButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children" | "type"
> & {
  /** 画面読み上げ用の名前（見た目には出さない） */
  label: string;
  /** お気に入りに入っているか（押された状態の見た目と aria-pressed） */
  pressed: boolean;
  /** 件数。省略したときは件数のバッジを出さない */
  count?: number;
};

/**
 * お気に入りのハート（マップの絞り込み・ショップバナー・お気に入りページで共通）。
 * シール風のチップに、ハートのイラストと（あれば）件数を出す。
 * 押したときの動作は呼び出し側の onClick に任せる。
 */
export function FavoriteHeartButton({
  label,
  pressed,
  count,
  className = "",
  ...rest
}: FavoriteHeartButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={`sticker flex min-h-[3rem] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-chip py-1 pl-1.5 pr-3.5 text-sm font-bold text-nicchyo-ink transition active:scale-[0.88] ${
        pressed ? "bg-tomato-soft" : "bg-white"
      } ${className}`}
      {...rest}
    >
      <SymbolHeart className="h-9 w-9" />
      {count !== undefined && (
        <span className="rounded-full bg-tomato px-2 text-xs font-bold text-white">
          {count}
        </span>
      )}
      <span className="sr-only">{label}</span>
    </button>
  );
}
