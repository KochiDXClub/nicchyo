import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n/LocaleContext";
import { useShops } from "./useShops";

afterEach(() => vi.unstubAllGlobals());

function List({ enabled }: { enabled: boolean }) {
  const { shops } = useShops(enabled);
  return <p>{shops[0]?.name}</p>;
}

it("お気に入りが空なら読まず、追加と言語切替でその言語の一覧を取得する", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ shops: [{ name: "八百屋" }] }))
    .mockResolvedValueOnce(Response.json({ shops: [{ name: "Greengrocer" }] }));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<List enabled={false} />);
  expect(fetcher).not.toHaveBeenCalled();
  view.rerender(<List enabled />);
  await screen.findByText("八百屋");
  view.rerender(<LocaleProvider locale="en"><List enabled /></LocaleProvider>);
  await screen.findByText("Greengrocer");
  expect(fetcher.mock.calls).toEqual([["/api/shops?v=2"], ["/api/shops?v=2&locale=en"]]);
});
