import brandColorsJson from "./brandColors.json";

/**
 * ブランドの 5 色（tailwind.config.js の nicchyo-* と同じ値）。
 *
 * Tailwind のクラスが使えない場所（MapLibre の paint・SVG・canvas・OG 画像・メール）で
 * 色を hex で直書きしないために、ここから読む。値の正は brandColors.json
 * （tailwind.config.js も同じファイルを読む）。変えるときは JSON だけを直す。
 *
 * className で使えるところは、この定数ではなく `bg-nicchyo-base` などのクラスを使う。
 */
export const brandColors = {
  /** ページの地（クリーム色）。nicchyo-base */
  base: brandColorsJson.base,
  /** 文字・輪郭の基準色。nicchyo-ink */
  ink: brandColorsJson.ink,
  /** メインの緑。nicchyo-primary */
  primary: brandColorsJson.primary,
  /** アクセントの黄。nicchyo-accent */
  accent: brandColorsJson.accent,
  /** 淡い緑。nicchyo-soft-green */
  softGreen: brandColorsJson.softGreen,
} as const;
