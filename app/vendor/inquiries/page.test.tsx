import { render, screen } from "@testing-library/react";
import { it, vi } from "vitest";
import VendorInquiriesPage from "./page";

vi.mock("../_services/inquiriesService", () => ({ fetchMyInquiries: async () => [], needsLogin: () => false }));
vi.mock("../_services/noticesService", () => ({
  fetchNotices: async () => ({ notices: [
    { id: "read", sender: "operator", title: "確認済み", body: "本文", createdAt: "2026-12-17", confirmed: true, important: false },
    { id: "normal", sender: "operator", title: "通常のお知らせ", body: "本文", createdAt: "2026-12-16", confirmed: false, important: false },
    { id: "important", sender: "operator", title: "大事な変更", body: "本文", createdAt: "2026-12-15", confirmed: false, important: true },
  ] }),
  confirmNotice: vi.fn(),
}));

it("新規連絡を一覧より先に見せ、未確認のお知らせと送信履歴へ移動できる", async () => {
  render(<VendorInquiriesPage />);
  const newLink = screen.getByRole("link", { name: "新しく連絡する" });
  expect(newLink).toHaveAttribute("href", "/vendor/inquiries/new");
  const notice = await screen.findByRole("link", { name: /お知らせ.*未確認 2件/ });
  expect(notice).toHaveAttribute("href", "#notices");
  expect(newLink.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole("link", { name: "送った連絡" })).toHaveAttribute("href", "#sent-inquiries");
  expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["大事な変更", "通常のお知らせ", "確認済み"]);
});
