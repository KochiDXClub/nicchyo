import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CityOutbox } from "./CityOutbox";

vi.mock("@/app/(public)/admin/outbox/components/OccurrenceNoticeSection", () => ({ OccurrenceNoticeSection: () => <p>開催回への投稿</p> }));
vi.mock("@/app/(public)/admin/outbox/components/SiteAnnouncementSection", () => ({
  SiteAnnouncementSection: ({ apiBase }: { apiBase: string }) => <p>来訪者への投稿先：{apiBase}</p>,
}));
vi.mock("@/app/(public)/admin/outbox/components/VendorNoticeSection", () => ({
  VendorNoticeSection: ({ apiBase, fixedSender }: { apiBase: string; fixedSender: string }) => <p>出店者への投稿先：{apiBase}・{fixedSender}</p>,
}));

it("管理画面と同じキーボードタブを使いながら、市の送信先と差出人だけを使う", () => {
  render(<CityOutbox />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("お知らせを出す");
  expect(screen.getAllByRole("tab")).toHaveLength(3);
  expect(screen.queryByRole("tab", { name: /メール/ })).not.toBeInTheDocument();
  const site = screen.getByRole("tab", { name: "サイト全体" });
  expect(screen.getByText("開催回への投稿")).toBeInTheDocument();
  fireEvent.click(site);
  expect(screen.getByText("来訪者への投稿先：/api/city")).toBeInTheDocument();
  site.focus();
  fireEvent.keyDown(site, { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: "出店者へのお知らせ" })).toHaveFocus();
  expect(screen.getByText("出店者への投稿先：/api/city・city")).toBeInTheDocument();
});
