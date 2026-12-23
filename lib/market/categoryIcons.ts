import { Citrus, Megaphone, Store, Tent, type LucideIcon } from "lucide-react";
import type { MarketEventCategory } from "./calendar";

/**
 * 予定の種類ごとのアイコン（lucide-react）。
 * 絵文字は端末ごとに絵柄が変わり、管理画面の決まり（docs/ADMIN_UI.md「絵文字」）にも合わないため、
 * 画面で種類を示すときはこちらを使う。読み上げは種類の名前（getCategoryPresentation の label）に任せ、
 * アイコン自体には aria-hidden を付ける。
 */
const CATEGORY_ICONS: Record<MarketEventCategory, LucideIcon> = {
  season: Citrus,
  vendor: Store,
  event: Tent,
  notice: Megaphone,
};

export function getCategoryIcon(category: MarketEventCategory): LucideIcon {
  return CATEGORY_ICONS[category];
}
