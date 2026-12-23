import { fetchCategories } from "@/lib/categories/server";
import { categoryKey } from "@/lib/categories/catalog";
import Link from "next/link";
import { CategoryArt, PageContainer } from "@/components/ui";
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
  const genres = categories.length ? categories.map(c => ({ category: c.name, id: c.id, color: getShopCategoryColor(categoryKey(c)) })) : GENRES.map(g => ({ ...g, id: g.category, color: getShopCategoryColor(g.category) }));
  const [t, s] = await Promise.all([getT(), getSiteText()]);
  return (
    <section aria-labelledby="landing-genres" className="mt-section md:mt-20">
      <PageContainer width="wide">
        <SectionHeading id="landing-genres">{s("landing.genres.title")}</SectionHeading>
        <ul className="mt-6 grid grid-cols-3 gap-3 md:grid-cols-7">
          {genres.map(({ category, id, color }) => (
            <li key={id}>
              <Link
                href={`/map?category=${encodeURIComponent(id)}`}
                prefetch={false}
                className="sticker flex h-full min-h-[8rem] flex-col items-center justify-center gap-1 rounded-tile bg-white px-1 py-2 text-center text-sm font-black leading-tight text-nicchyo-ink"
                // 下に落ちる影の色を、地図の屋台と同じカテゴリ色にして、絵と地図をつなぐ
                style={{ borderBottomColor: color }}
              >
                <CategoryArt category={category} className="h-20 w-20" />
                {t(category)}
              </Link>
            </li>
          ))}
        </ul>
      </PageContainer>
    </section>
  );
}
