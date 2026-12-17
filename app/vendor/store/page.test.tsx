import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import VendorStorePage from "./page";

const { open, startQueue, useAuth } = vi.hoisted(() => ({ open: vi.fn(), startQueue: vi.fn(), useAuth: vi.fn() }));

vi.mock("@/lib/auth/AuthContext", () => ({ useAuth }));
vi.mock("./useStoreStudio", () => ({
  useStoreStudio: () => ({
    status: "ready", snapshot: {}, groups: [], answeredCount: 0, total: 0,
    isComplete: true, openedQuestion: null, open, startQueue,
  }),
  countsForGrowth: vi.fn(),
}));
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("@/app/(public)/consult/components/GrandmaAvatar", () => ({ default: () => null }));
vi.mock("@/components/vendor/VendorBackdrop", () => ({ default: () => null }));
vi.mock("@/components/vendor/VendorSeasonInvitation", () => ({ default: () => null }));
vi.mock("./components/StallHero", () => ({ default: () => null }));
vi.mock("./components/CheerBubble", () => ({ default: () => null }));
vi.mock("./components/AskSheet", () => ({ default: () => null }));

beforeEach(() => {
  open.mockClear();
  startQueue.mockClear();
  useAuth.mockReturnValue({ user: { vendorId: "store", shopMembership: { role: "owner", permissions: [] } } });
  window.history.replaceState({}, "", "/vendor/store");
});

describe("店舗情報へのショートカット", () => {
  it("今週の商品から既存の質問だけを開く", async () => {
    window.history.replaceState({}, "", "/vendor/store?edit=weekly-products");
    render(<VendorStorePage />);
    await waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith("weekly-products"));
    expect(startQueue).not.toHaveBeenCalled();
  });

  it("既存の続きへの導線を保つ", () => {
    window.history.replaceState({}, "", "/vendor/store?continue=1");
    render(<VendorStorePage />);
    expect(startQueue).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  it("店舗情報を編集できないメンバーは URL からも開かない", () => {
    useAuth.mockReturnValue({ user: { vendorId: "store", shopMembership: { role: "member", permissions: ["post"] } } });
    window.history.replaceState({}, "", "/vendor/store?edit=weekly-products");
    render(<VendorStorePage />);
    expect(open).not.toHaveBeenCalled();
  });
});
