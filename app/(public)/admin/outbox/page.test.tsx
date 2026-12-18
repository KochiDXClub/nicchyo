import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const replace = vi.fn();
let query = "";
let permissions = { isAdmin: true };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query),
  usePathname: () => "/admin/outbox",
}));
vi.mock("@/lib/auth/AuthContext", () => ({ useAuth: () => ({ permissions, isLoading: false }) }));
// 画面は本物の共通部品（AdminPage・AdminTabs）で描く。サイドバーを含む外枠（AdminLayout）だけ外す
vi.mock("@/components/admin/AdminLayout", () => ({ AdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("./components/OccurrenceNoticeSection", () => ({ OccurrenceNoticeSection: () => <p>開催回のお知らせのフォーム</p> }));
vi.mock("./components/SiteAnnouncementSection", () => ({ SiteAnnouncementSection: () => <p>サイト内のお知らせのフォーム</p> }));
vi.mock("./components/VendorNoticeSection", () => ({ VendorNoticeSection: () => <p>出店者へのお知らせのフォーム</p> }));
vi.mock("./components/BroadcastEmailSection", () => ({ BroadcastEmailSection: () => <p>お知らせメールのフォーム</p> }));

import OutboxPage from "./page";

beforeEach(() => {
  replace.mockClear();
  query = "";
  permissions = { isAdmin: true };
});

describe("お知らせ（送信）のページ", () => {
  it("フォームは縦に並べず、タブで1つずつ開く（最初はサイト内のお知らせ）", () => {
    render(<OutboxPage />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["開催回のお知らせ", "サイト全体", "出店者へのお知らせ", "お知らせメール"]);
    expect(screen.getByRole("tab", { name: "サイト全体" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("サイト内のお知らせのフォーム")).toBeTruthy();
    expect(screen.queryByText("開催回のお知らせのフォーム")).toBeNull();
    expect(screen.queryByText("出店者へのお知らせのフォーム")).toBeNull();
    expect(screen.queryByText("お知らせメールのフォーム")).toBeNull();
  });

  it("タブを切り替えると、もう一方のフォームだけが出て、?tab= に残る", () => {
    render(<OutboxPage />);
    fireEvent.click(screen.getByRole("tab", { name: "お知らせメール" }));
    expect(screen.getByText("お知らせメールのフォーム")).toBeTruthy();
    expect(screen.queryByText("サイト内のお知らせのフォーム")).toBeNull();
    expect(replace).toHaveBeenCalledWith("/admin/outbox?tab=email", { scroll: false });
  });

  it("開催回タブに切り替えると、開催回のフォームだけが出てURLにも残る", () => {
    render(<OutboxPage />);
    const tab = screen.getByRole("tab", { name: "開催回のお知らせ" });
    fireEvent.click(tab);
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("開催回のお知らせのフォーム")).toBeTruthy();
    expect(screen.queryByText("サイト内のお知らせのフォーム")).toBeNull();
    expect(screen.queryByText("出店者へのお知らせのフォーム")).toBeNull();
    expect(screen.queryByText("お知らせメールのフォーム")).toBeNull();
    expect(replace).toHaveBeenCalledWith("/admin/outbox?tab=occurrence", { scroll: false });
  });

  it("?tab=occurrence で開催回のお知らせを直接開ける", () => {
    query = "tab=occurrence";
    render(<OutboxPage />);
    expect(screen.getByRole("tab", { name: "開催回のお知らせ" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("開催回のお知らせのフォーム")).toBeTruthy();
    expect(screen.queryByText("サイト内のお知らせのフォーム")).toBeNull();
  });

  it("?tab=email で直接開ける", () => {
    query = "tab=email";
    render(<OutboxPage />);
    expect(screen.getByText("お知らせメールのフォーム")).toBeTruthy();
  });

  it("管理者でなければ何も出さない", () => {
    permissions = { isAdmin: false };
    const { container } = render(<OutboxPage />);
    expect(container.firstChild).toBeNull();
  });
});
