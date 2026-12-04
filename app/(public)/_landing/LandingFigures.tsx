import { Calendar, Footprints, Store } from "lucide-react";
import { getLocale } from "@/lib/i18n/server";

/**
 * 日曜市を三つの数字で言う。文章にしない（距離・店数・曜日）。
 * 数字は地図の案内（mapIntro.lead）と同じ内容
 */
export default async function LandingFigures() {
  const en = (await getLocale()) === "en";
  const items = [
    { icon: Footprints, value: "1.3", unit: "km", label: en ? "long" : "ずっと続く" },
    { icon: Store, value: "300", unit: en ? "shops" : "店", label: en ? "stalls" : "およそ" },
    { icon: Calendar, value: en ? "Sun" : "日", unit: "", label: en ? "every" : "毎週" },
  ];
  return (
    <section aria-label={en ? "The market in numbers" : "日曜市の数字"} className="border-t border-nicchyo-ink px-gutter py-block">
      <ul className="mx-auto grid max-w-[32rem] grid-cols-3 gap-2 text-center">
        {items.map(({ icon: Icon, value, unit, label }) => (
          <li key={label} className="flex flex-col items-center">
            <Icon aria-hidden className="h-8 w-8" strokeWidth={1.8} />
            <p className="mt-3 flex items-baseline justify-center font-display text-fig-md leading-none">
              {value}
              <span className="ml-0.5 text-lg font-bold">{unit}</span>
            </p>
            <p className="mt-2 text-base text-nicchyo-ink/70">{label}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
