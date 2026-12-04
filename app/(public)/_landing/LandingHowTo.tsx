import { PageContainer, GrandmaFace, SymbolMap, SymbolSearch } from "@/components/ui";
import { getSiteText, getT } from "@/lib/i18n/server";
import SectionHeading from "./SectionHeading";
import HowToStep from "./HowToStep";
import InView from "./InView";
import { BannerScreen, ConsultScreen, MapScreen } from "./HowToScreens";
import "./landing.css";

/**
 * nicchyoの使い方（B「イラスト中心」）。3つの手順を絵と一言で見せる。
 * タイトルをタップすると、その手順の見本の画面が開く（地図でさがす → お店をひらく → にちよさんに聞く）。
 */
export default async function LandingHowTo() {
  const [t, s] = await Promise.all([getT(), getSiteText()]);
  const steps = [
    { no: "1", title: s("landing.howTo.1.title"), art: <SymbolMap aria-hidden className="h-16 w-16 shrink-0" />, bg: "bg-sun-soft", demo: <InView className="landing-phone landing-demo"><MapScreen t={t} s={s} /></InView> },
    { no: "2", title: s("landing.howTo.2.title"), art: <SymbolSearch aria-hidden className="h-16 w-16 shrink-0" />, bg: "bg-leaf-soft", demo: <InView className="landing-phone landing-demo"><BannerScreen t={t} s={s} /></InView> },
    { no: "3", title: s("landing.howTo.3.title"), art: <GrandmaFace aria-hidden className="h-16 w-16 shrink-0" />, bg: "bg-tomato-soft", demo: <InView className="landing-phone landing-demo"><ConsultScreen t={t} s={s} /></InView> },
  ];
  return (
    <section aria-labelledby="landing-howto" className="mt-section md:mt-20">
      <PageContainer width="wide">
        <SectionHeading id="landing-howto">{s("landing.howTo.title")}</SectionHeading>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {steps.map(({ no, title, art, bg, demo }) => (
            <HowToStep key={no} no={no} title={title} art={art} bg={bg}>
              {demo}
            </HowToStep>
          ))}
        </ol>
      </PageContainer>
    </section>
  );
}
