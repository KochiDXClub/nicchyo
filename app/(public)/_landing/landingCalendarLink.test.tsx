import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LandingFooter from "./LandingFooter";
import LandingHeroPc from "./LandingHeroPc";
import LandingHero from "./LandingHero";

vi.mock("@/lib/i18n/server", () => ({
  getSiteText: async () => (key: string) => key,
  getT: async () => (value: string) => value,
}));
vi.mock("./LandingHeroPc", { spy: true });
vi.mock("@/components/navigation/LanguageSwitcher", () => ({ default: () => null }));
vi.mock("./MapFab", () => ({ default: () => null }));

describe("トップの開催情報導線", () => {
  it("PCのヒーローには開催日のリンクを置かず、地図と検索を残す", async () => {
    const { container } = render(await LandingHeroPc({}));
    expect(container.querySelector('[href="/story"]')).toBeNull();
    expect(container.querySelector('a[href="/map"]')).not.toBeNull();
    expect(screen.getByRole("searchbox")).toHaveAttribute("name", "q");
  });

  it("スマホのヒーローにも開催日のリンクを置かない", async () => {
    vi.mocked(LandingHeroPc).mockReturnValueOnce(null as never);
    const { container } = render(await LandingHero({}));
    expect(container.querySelector('[href="/story"]')).toBeNull();
    expect(container.querySelector('a[href="/map"]')).not.toBeNull();
    expect(screen.getByRole("searchbox")).toHaveAttribute("name", "q");
  });

  it("フッターに開催日と近況へのリンクをひとつ置く", async () => {
    render(await LandingFooter());
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "開催日と近況" })).toHaveAttribute("href", "/story");
    expect(footer.querySelectorAll('[href="/story"]')).toHaveLength(1);
  });
});
