import { TileAccessory, TileFood, TileShokubutsu, TileTezukuri, TileTools, TileVegetables, TileZakka } from "./illustrations";

/**
 * カテゴリ名から、描いた絵のタイルを選ぶ。名前は管理画面で変えられるので、部分一致で寄せる。
 * 絵が無い名前は雑貨の絵になる（空欄にしない）。
 */
export function CategoryArt({ category, className }: { category: string; className?: string }) {
  if (/野菜|果物|食材/.test(category)) return <TileVegetables className={className} />;
  if (/食べ|飲|グルメ|フード/.test(category)) return <TileFood className={className} />;
  if (/道具|工具/.test(category)) return <TileTools className={className} />;
  if (/植物|苗|花/.test(category)) return <TileShokubutsu className={className} />;
  if (/アクセ/.test(category)) return <TileAccessory className={className} />;
  if (/手作り|工芸/.test(category)) return <TileTezukuri className={className} />;
  return <TileZakka className={className} />;
}
