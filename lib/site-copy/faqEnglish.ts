import faqEn from "@/content/i18n/faq.en.json";
import type { Locale } from "@/lib/i18n/config";
import { DEFAULT_SITE_COPY, faqEnglishKey, type FaqField, type SiteCopy } from "./content";

type FaqItem = SiteCopy["faq"][number];

const initialEnglish: Partial<Record<string, Record<FaqField, string>>> = faqEn;
const initialJapanese = new Map(DEFAULT_SITE_COPY.faq.map((item) => [item.id, item]));

/** コードに置いた初期の英訳。日本語が初期値から変わっていれば、古い英訳なので使わない */
export function initialFaqEnglish(item: FaqItem, field: FaqField): string | undefined {
  return initialJapanese.get(item.id)?.[field] === item[field] ? initialEnglish[item.id]?.[field] : undefined;
}

/**
 * 公開版の質問と回答を、今のロケールの文にする。
 * 英語は「今の日本語に合う保存済みの英訳 → 初期の英訳 → 日本語」の順で、質問と回答を別々に選ぶ
 * （ほかのサイト文言の resolveSiteTexts・siteTextFor と同じ決まり）。
 */
export function resolveSiteFaq(copy: SiteCopy, locale: Locale): SiteCopy["faq"] {
  if (locale !== "en") return copy.faq;
  const localize = (item: FaqItem, field: FaqField) => {
    const saved = copy.en?.texts[faqEnglishKey(item.id, field)];
    return saved?.source === item[field] ? saved.text : initialFaqEnglish(item, field) ?? item[field];
  };
  return copy.faq.map((item) => ({ ...item, q: localize(item, "q"), a: localize(item, "a") }));
}
