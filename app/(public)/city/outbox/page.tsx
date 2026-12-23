import type { Metadata } from "next";
import { CityOutbox } from "./CityOutbox";

export const metadata: Metadata = {
  title: "お知らせを出す",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** 高知市（市役所）から、サイトの来訪者と出店者へお知らせを出す */
export default function CityOutboxPage() {
  return <CityOutbox />;
}
