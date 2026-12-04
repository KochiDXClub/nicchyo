import { PageContainer, GrandmaFace, SymbolMap, SymbolSearch } from "@/components/ui";
import { getSiteText } from "@/lib/i18n/server";
import SectionHeading from "./SectionHeading";

/**
 * nicchyoの使い方（B「イラスト中心」）。動く見本の画面ではなく、3つの手順を絵と一言で見せる。
 * 地図でさがす → お店をひらく → にちよさんに聞く。説明文は添えない
 */
export default async function LandingHowTo() {
  const s = await getSiteText();
  const steps = [
    { no: "1", title: s("landing.howTo.1.title"), Art: SymbolMap, bg: "bg-sun-soft" },
    { no: "2", title: s("landing.howTo.2.title"), Art: SymbolSearch, bg: "bg-leaf-soft" },
    { no: "3", title: s("landing.howTo.3.title"), Art: GrandmaFace, bg: "bg-tomato-soft" },
  ];
  return (
    <section aria-labelledby="landing-howto" className="mt-section md:mt-20">
      <PageContainer width="wide">
        <SectionHeading id="landing-howto">{s("landing.howTo.title")}</SectionHeading>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {steps.map(({ no, title, Art, bg }) => (
            <li key={no} className={`sticker flex min-h-[5.5rem] items-center gap-4 rounded-tile ${bg} px-4 py-3`}>
              <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-nicchyo-ink text-lg font-black text-white">
                {no}
              </span>
              <span className="min-w-0 flex-1 text-xl font-black text-nicchyo-ink">{title}</span>
              <Art aria-hidden className="h-16 w-16 shrink-0" />
            </li>
          ))}
        </ol>
      </PageContainer>
    </section>
  );
}
