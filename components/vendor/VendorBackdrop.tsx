import { DecorativeBackdrop } from "@/components/overlay/Backdrop";
/**
 * 出店者向けページの背景。AI 相談ページと同じグラデーションを画面に固定して敷く。
 * 出店者トップ（/my-shop）と店舗情報の編集（/vendor/store）で同じ世界観にするための共通部品。
 * 中身は z-10 以上に置く。
 */
export default function VendorBackdrop() {
  return (
    <DecorativeBackdrop className="z-0 bg-[var(--consult-bg)]" />
  );
}
