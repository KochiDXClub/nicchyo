import type { ShopProfile } from "@/app/(public)/map/types/shopData";
import type { Locale } from "@/lib/i18n/config";
import { translate } from "@/lib/i18n/translate";
import { WEEKDAY_JA } from "@/lib/market/marketPick";
import { nextSundayJstString } from "@/lib/time/jstDate";

/**
 * 出店者が `date`（次の開催日）を「出店しない日」に登録していれば、出店状況を vendor_closed にする。
 * 市全体の中止・休み（market_closed）はお店の都合より優先する。
 * 地図の位置は変えない（登録の誤り1つで店が地図から消えないように）。
 * 配置日（assignmentMarketDate）は外す。残すと当日に「今日出店中」とお休みが並んで出るため。
 */
export function withVendorClosedDay<T extends Pick<ShopProfile, "closedDates" | "nextMarketStatus" | "assignmentMarketDate">>(shop: T, date: string): T {
  if (shop.nextMarketStatus === "market_closed" || !shop.closedDates?.includes(date)) return shop;
  return { ...shop, nextMarketStatus: "vendor_closed" as const, assignmentMarketDate: null };
}

/**
 * 次の市での出店状況の一言。日曜市は従来の文言（次の日曜…）のまま。
 * 日曜市以外の市の店は、市名と曜日を出して、日曜に出るように読めないようにする。
 */
export function nextMarketStatusLabel(shop: ShopProfile, locale: Locale = "ja"): string | null {
  const other = shop.nextMarketLabel && shop.nextMarketLabel.weekday !== 0 ? shop.nextMarketLabel : null;
  if (other) {
    return otherMarketLabel(shop, other, locale);
  }
  let label: string;
  switch (shop.nextMarketStatus) {
    case "scheduled": label = shop.hasMapLocation === false ? "次の日曜は出店予定（場所を確認中）" : "次の日曜は出店予定"; break;
    case "not_scheduled": label = "次の日曜は出店予定なし"; break;
    case "market_closed": label = "次の日曜市は中止・休み"; break;
    case "vendor_closed": label = "次の日曜はお店がお休み"; break;
    case "unknown": label = "次の日曜の出店予定を確認中"; break;
    default: return null;
  }
  return translate(locale, label);
}

/**
 * 次の日曜より先に控えている、お店の「出店しない日」の一言（例: 「次のお休みは12月20日（日）」）。
 * 次の日曜のことは nextMarketStatusLabel が出す（お店のお休み・市の中止とも）ので、それより後の日だけを出す。
 * 状況の行がすでに「次の日曜はお休み」と言っているときは、「次のお休み」がどちらを指すか迷わないよう「その次のお休み」と言う。
 * 出店しない日は日曜市の日曜だけ登録できるため、日曜市以外の市の店や、日曜でない日（DB へ直接入った値）は出さない。
 */
export function upcomingClosedDayLabel(shop: ShopProfile, locale: Locale = "ja", now: Date = new Date()): string | null {
  if (shop.nextMarketLabel && shop.nextMarketLabel.weekday !== 0) return null;
  const nextSunday = nextSundayJstString(now);
  const date = shop.closedDates?.find((d) => d > nextSunday && new Date(`${d}T00:00:00Z`).getUTCDay() === 0);
  if (!date) return null;
  const [, month, day] = date.split("-").map(Number);
  const dateLabel = locale === "en"
    ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(Date.UTC(2000, month - 1, day))
    : `${month}月${day}日`;
  const nextSundayIsClosed = shop.nextMarketStatus === "vendor_closed" || shop.nextMarketStatus === "market_closed";
  const label = nextSundayIsClosed ? "その次のお休みは{date}（日）" : "次のお休みは{date}（日）";
  return translate(locale, label).replace("{date}", dateLabel);
}

/** 英語の曜日（WEEKDAY_JA と同じ並び。0 = 日曜） */
const WEEKDAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/**
 * 日曜市以外の市の店の一言（例: 「木曜市（毎週木曜）に出店予定」）。
 * 辞書は差し込み付きの決まった文をキーにし、市名と曜日はあとから入れる。
 * 組み立て済みの文を訳そうとすると、辞書と一致せず英語ページでも日本語のまま出るため。
 */
function otherMarketLabel(shop: ShopProfile, market: { name: string; weekday: number }, locale: Locale): string | null {
  let template: string;
  switch (shop.nextMarketStatus) {
    case "scheduled":
      template = shop.hasMapLocation === false ? "{market}（毎週{weekday}曜）に出店予定（場所を確認中）" : "{market}（毎週{weekday}曜）に出店予定";
      break;
    case "not_scheduled": template = "{market}（毎週{weekday}曜）の出店予定なし"; break;
    case "market_closed": template = "{market}（毎週{weekday}曜）は中止・休み"; break;
    case "unknown": template = "{market}（毎週{weekday}曜）の出店予定を確認中"; break;
    default: return null;
  }
  // 市名は辞書にあれば訳す（無い市は日本語のまま）
  const weekday = locale === "ja" ? WEEKDAY_JA[market.weekday] : WEEKDAY_EN[market.weekday];
  // 関数で渡す: 文字列で渡すと、市名に含まれる "$&" などが置換パターンとして解釈される
  const marketName = translate(locale, market.name);
  return translate(locale, template)
    .replace("{market}", () => marketName)
    .replace("{weekday}", () => weekday ?? "");
}
