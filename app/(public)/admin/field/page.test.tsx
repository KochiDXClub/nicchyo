import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AdminFieldPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/admin/field" }));
vi.mock("@/lib/auth/AuthContext", () => ({ useAuth: () => ({ permissions: { isAdmin: true }, isLoading: false }) }));
// 画面は本物の共通部品（AdminPage など）で描く。サイドバーを含む外枠（AdminLayout）だけ外す
vi.mock("@/components/admin/AdminLayout", () => ({ AdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("./components/NewShopForm", () => ({ NewShopForm: () => null }));

afterEach(() => vi.unstubAllGlobals());

it("複数の出店場所を表示し、どの場所からも店舗を検索できる", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ shops: [{
    id: "vendor-1", name: "八百屋", listingStatus: "allowed", category: "野菜", hasPhoto: true,
    hasLocation: true, storeNumber: null,
    places: [{ storeNumber: 12, address: "5-1" }, { storeNumber: 34, address: null }],
  }] }) })));
  render(<AdminFieldPage />);
  expect(await screen.findByLabelText("出店場所が複数")).toBeTruthy();
  expect(screen.getByText("登録場所（旧配置を含む）：住所 5-1、住所未設定（店番 34）")).toBeTruthy();
  fireEvent.change(screen.getByPlaceholderText("店名、または住所番号"), { target: { value: "34" } });
  expect(screen.getByText("八百屋")).toBeTruthy();
  fireEvent.change(screen.getByPlaceholderText("店名、または住所番号"), { target: { value: "5" } });
  expect(screen.getByText("八百屋")).toBeTruthy();
  fireEvent.change(screen.getByPlaceholderText("店名、または住所番号"), { target: { value: "99" } });
  expect(screen.queryByText("八百屋")).toBeNull();
});
