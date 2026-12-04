import { fetchCategories } from "@/lib/categories/server";
import { categoryKey } from "@/lib/categories/catalog";
import Link from "next/link";
import { PageContainer } from "@/components/ui";
import { getSiteText, getT } from "@/lib/i18n/server";
import { getShopCategoryColor } from "../map/config/shopCategories";
import { GENRES } from "./content";
import SectionHeading from "./SectionHeading";

/**
 * 「何に興味ある？」。店舗カテゴリ7つを、白いタイルで並べる。
 * 押すと地図をひらき、そのカテゴリで絞り込む（/map?category=）。絵は public/images/landing/art/
 */
export default async function LandingGenres() {
  const categories = await fetchCategories().catch(() => []);
  const genres = categories.length ? categories.map(c => ({ category: c.name, id: c.id, art: GENRES.find(g => g.category === categoryKey(c))?.art ?? "/images/landing/art/genre-zakka.svg", color: getShopCategoryColor(categoryKey(c)) })) : GENRES.map(g => ({ ...g, id: g.category, color: getShopCategoryColor(g.category) }));
  const [t, s] = await Promise.all([getT(), getSiteText()]);
  return (
    <section aria-labelledby="landing-genres" className="border-t border-nicchyo-ink py-block">
      <PageContainer width="wide">
        <SectionHeading id="landing-genres">{s("landing.genres.title")}</SectionHeading>
        <ul className="mt-6 grid grid-cols-3 gap-3 md:grid-cols-7">
          {genres.map(({ category, id, art }) => (
            <li key={id}>
              <Link
                href={`/map?category=${encodeURIComponent(id)}`}
                className="flex h-full flex-col items-center gap-1.5 min-h-tap rounded-card bg-amber-50 px-1.5 py-3 text-center text-sm font-bold leading-tight text-nicchyo-ink transition active:bg-amber-100 motion-reduce:transition-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 手描きの SVG（最適化の対象外） */}
                <img src={art} alt="" width={64} height={64} className="h-14 w-14" />
                {t(category)}
              </Link>
            </li>
          ))}
        </ul>
      </PageContainer>
    </section>
  );
}
