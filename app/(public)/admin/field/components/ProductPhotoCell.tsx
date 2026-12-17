"use client";

import { Camera, Loader2, X } from "lucide-react";
import { AdminButton } from "@/components/admin";
import { cn } from "@/lib/utils/cn";

/**
 * 現場登録の「売っているもの」1行ぶんの写真ボタン（小さな正方形）。タップで写真を撮る・選ぶ。
 * 写真を置けるのは、保存済みの商品で、店舗の写真の使用許可を記録済みのときだけ（disabledReason に理由を渡す）。
 * 写真を外す×印は許可の有無によらず出す（許可を取り下げた店舗の写真も外せるように）。
 */
export function ProductPhotoCell({
  name,
  imageUrl,
  busy,
  disabledReason,
  onPick,
  onRemove,
}: {
  name: string;
  imageUrl?: string;
  busy: boolean;
  /** 写真を置けない理由。あれば押せない */
  disabledReason?: string;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const label = name.trim() || "この行";
  const disabled = busy || !!disabledReason;
  return (
    <div className="relative h-12 w-12 shrink-0">
      <label
        title={disabledReason}
        className={cn(
          "flex h-full w-full cursor-pointer items-center justify-center overflow-hidden rounded-btn bg-white text-nicchyo-ink/70 ring-1 ring-inset ring-nicchyo-ink/55",
          "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-nicchyo-ink",
          disabled && "pointer-events-none opacity-45"
        )}
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt={`${label}の写真`} className="h-full w-full object-cover" />
        ) : busy ? (
          <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Camera className="h-5 w-5" aria-hidden="true" />
        )}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={imageUrl ? `${label}の写真を変える` : `${label}の写真を選ぶ`}
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) onPick(file);
          }}
        />
      </label>
      {imageUrl && !busy ? (
        // 見た目は角の小さな丸。確認なしで外れるため、押せる範囲は写真（変える）にかからない 32px にとどめる（44px の例外）。
        // AdminButton の min-h-tap は tailwind-merge では消えず、CSS の並びで勝つため、!min-h-0 で打ち消す
        <AdminButton
          variant="ghost"
          onClick={onRemove}
          aria-label={`${label}の写真を外す`}
          className="absolute -right-2 -top-2 z-10 h-8 !min-h-0 w-8 p-0 hover:bg-transparent"
        >
          <span className="grid size-6 place-items-center rounded-chip bg-white text-nicchyo-ink/70 ring-1 ring-line">
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </AdminButton>
      ) : null}
    </div>
  );
}
