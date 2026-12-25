import activitiesJson from "@/content/activities.json";

export type ActivityCategory = "行政連携" | "現地調査" | "発表" | "受賞";

export type ActivityItem = {
  slug: string;
  date: string;
  title: string;
  note?: string;
  image?: string;
  externalLink?: {
    label: string;
    href: string;
    image?: string;
  };
  category: ActivityCategory;
  summary: string;
  sections: Array<{
    heading: string;
    body: string;
  }>;
};

/**
 * カテゴリのバッジ色。/activities と /support の両方で同じ見え方にするため、
 * データと一緒にここに置く（片方だけ色が変わると別の分類に見える）
 */
export const ACTIVITY_CATEGORY_STYLES: Record<ActivityCategory, string> = {
  行政連携: "bg-[#efe1ce] text-[#7b4721]",
  現地調査: "bg-[#f7e8d7] text-[#8b4d20]",
  発表: "bg-[#f1e5d4] text-[#754420]",
  受賞: "bg-[#f6ead7] text-[#7d4b1f]",
};

export const ACTIVITY_CATEGORIES: readonly ActivityCategory[] = ["行政連携", "現地調査", "発表", "受賞"];

/**
 * 記事の本体は content/activities.json。
 * Notion の「取り組み」データベースを公開し、ビルド前に scripts/notion/fetch-activities.mjs が
 * この JSON を書き換える（未設定・取得失敗時はコミット済みの内容をそのまま使う）。
 * 書き方は docs/NOTION_ACTIVITIES.md を参照。
 */
export const ACTIVITIES: ActivityItem[] = (activitiesJson as unknown as ActivityItem[]).filter(
  (activity) => ACTIVITY_CATEGORIES.includes(activity.category)
);

/**
 * Notion から入る画像は外部URL（https://…）のことがある。
 * next/image は許可していないホストだとエラーになるため、外部画像は最適化を通さずそのまま出す
 */
export function isExternalActivityImage(src: string) {
  return /^https?:\/\//.test(src);
}

export function parseJapaneseDateToNumber(value: string) {
  const match = value.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (!match) return 0;
  const [, year, month, day] = match;
  return Number(`${year}${month.padStart(2, "0")}${day.padStart(2, "0")}`);
}

export function getActivitiesSortedDesc() {
  return [...ACTIVITIES].sort(
    (a, b) => parseJapaneseDateToNumber(b.date) - parseJapaneseDateToNumber(a.date)
  );
}

export function getActivityBySlug(slug: string) {
  return ACTIVITIES.find((activity) => activity.slug === slug) ?? null;
}
