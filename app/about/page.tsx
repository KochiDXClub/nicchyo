import React from "react";
import { fetchWeeklyVisitors } from "@/lib/analytics/visitorStats.server";
import { getSiteText } from "@/lib/i18n/server";
import AboutStory from "./AboutStory";

export async function generateMetadata() {
  const s = await getSiteText();
  return { title: s("about.meta.title"), description: s("about.meta.description") };
}

export default async function AboutPage() {
  const weeklyVisitors = await fetchWeeklyVisitors();

  return (
    <main className="min-h-screen bg-amber-50">
      <AboutStory weeklyVisitors={weeklyVisitors} />
    </main>
  );
}
