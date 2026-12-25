/**
 * /api/analytics/count が受け付ける「件数だけを数える」計測（#1069）。
 * 種類（kind）ごとに受け付ける値を決め、それ以外は捨てる。種類を足すときは、
 * ここに型と case を足し、route.ts の countTarget にも case を足す。
 */
import { PRESENCE_AREAS, type PresenceArea } from "@/lib/analytics/chomePresenceWindow";
import { isLocale, type Locale } from "@/lib/i18n/config";

/** 利用回数を数える機能。DB の usage_daily.feature の CHECK と揃える */
export const USAGE_FEATURES = ["map", "consult", "search", "shop"] as const;
export type UsageFeature = (typeof USAGE_FEATURES)[number];

/**
 * usage … 機能の利用（usage_daily）。
 * locale … 開いて 3 分たった時点の言語と、それまでに言語を切り替えたか（locale_daily）。
 *          言語は lib/i18n/config.ts の LOCALES で、DB の locale_daily.locale の CHECK と揃える。
 * chome … 丁目ごとの混み具合（chome_presence_10min）。端末の中で求めた丁目の区分だけを受け取り、
 *          緯度・経度・精度などの余計なキーが付いていたら丸ごと断る。
 */
export type CountEvent =
  | { kind: "usage"; feature: UsageFeature }
  | { kind: "locale"; locale: Locale; switched: boolean }
  | { kind: "chome"; area: PresenceArea };

/** API が受け取った body を検証する。知らない種類・値・余計なキーがあれば null */
export function parseCountEvent(body: unknown): CountEvent | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  switch (record.kind) {
    case "usage": {
      if (Object.keys(record).some((key) => key !== "kind" && key !== "feature")) return null;
      const feature = record.feature as UsageFeature;
      if (!USAGE_FEATURES.includes(feature)) return null;
      return { kind: "usage", feature };
    }
    case "locale": {
      if (Object.keys(record).some((key) => key !== "kind" && key !== "locale" && key !== "switched")) return null;
      if (!isLocale(record.locale) || typeof record.switched !== "boolean") return null;
      return { kind: "locale", locale: record.locale, switched: record.switched };
    }
    case "chome": {
      if (Object.keys(record).some((key) => key !== "kind" && key !== "area")) return null;
      const area = record.area as PresenceArea;
      if (!PRESENCE_AREAS.includes(area)) return null;
      return { kind: "chome", area };
    }
    default:
      return null;
  }
}
