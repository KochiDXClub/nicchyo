import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NewShopForm } from "./NewShopForm";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/admin/toast", () => ({ showToast: { success: vi.fn(), error: vi.fn() } }));

const shops = [{ id: "s1", name: "はなや", storeNumber: 12 }];
const calls: { url: string; method: string; body?: unknown }[] = [];

beforeEach(() => {
  calls.length = 0;
  push.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
      if (url.includes("/categories")) return new Response(JSON.stringify({ categories: [{ id: "c1", name: "食べ物" }] }));
      if (url.includes("/field-markers"))
        return new Response(
          JSON.stringify({
            markets: [
              { id: "mk-sunday", name: "日曜市" },
              { id: "mk-other", name: "別の市" },
            ],
            markers: [
              { markerId: "m-12", marketId: "mk-sunday", markerNumber: 12 },
              { markerId: "m-40", marketId: "mk-other", markerNumber: 40 },
            ],
          }),
        );
      return new Response(JSON.stringify({ ok: true, id: "new-id" }), { status: 201 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("NewShopForm", () => {
  it("店名を入れて作ると、店舗の編集画面へ進む", async () => {
    render(<NewShopForm shops={shops} onClose={() => {}} />);
    const button = screen.getByRole("button", { name: "この店舗を作る" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("店名"), { target: { value: "新しい八百屋" } });
    fireEvent.click(button);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/field/new-id"));
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({
      shop_name: "新しい八百屋",
      category_id: null,
      marker_id: null,
      confirm_duplicate: false,
    });
  });

  it("市を選ぶまで出店位置は選べず、選んだ市の出店位置だけが並ぶ", async () => {
    render(<NewShopForm shops={shops} onClose={() => {}} />);
    await screen.findByRole("option", { name: "日曜市" });
    const markerSelect = screen.getByLabelText("出店位置（あとで選んでもよい）") as HTMLSelectElement;
    expect(markerSelect.disabled).toBe(true);
    expect(screen.queryByRole("option", { name: "出店位置 40" })).toBeNull();

    fireEvent.change(screen.getByLabelText("市"), { target: { value: "mk-sunday" } });
    expect(markerSelect.disabled).toBe(false);
    expect(screen.getByRole("option", { name: "出店位置 12" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "出店位置 40" })).toBeNull();
  });

  it("市を変えると、前の市で選んだ出店位置は外れる", async () => {
    render(<NewShopForm shops={shops} onClose={() => {}} />);
    fireEvent.change(await screen.findByLabelText("市"), { target: { value: "mk-sunday" } });
    fireEvent.change(screen.getByLabelText("出店位置（あとで選んでもよい）"), { target: { value: "m-12" } });
    fireEvent.change(screen.getByLabelText("市"), { target: { value: "mk-other" } });
    expect((screen.getByLabelText("出店位置（あとで選んでもよい）") as HTMLSelectElement).value).toBe("");
  });

  it("出店位置を選んで作ると、その id を紐づけとして送る（座標は送らない）", async () => {
    render(<NewShopForm shops={shops} onClose={() => {}} />);
    fireEvent.change(await screen.findByLabelText("市"), { target: { value: "mk-sunday" } });
    await screen.findByRole("option", { name: "出店位置 12" });
    fireEvent.change(screen.getByLabelText("店名"), { target: { value: "新しい八百屋" } });
    fireEvent.change(screen.getByLabelText("出店位置（あとで選んでもよい）"), { target: { value: "m-12" } });
    fireEvent.click(screen.getByRole("button", { name: "この店舗を作る" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/field/new-id"));
    const body = calls.find((c) => c.method === "POST")!.body as Record<string, unknown>;
    expect(body).toMatchObject({ shop_name: "新しい八百屋", marker_id: "m-12" });
    expect(body).not.toHaveProperty("lat");
  });

  it("同じ名前の店舗があるときは、その店舗を見せ、確かめるまで作れない", async () => {
    render(<NewShopForm shops={shops} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("店名"), { target: { value: "はなや" } });

    expect(screen.getByText("同じ名前の店舗がすでにあります")).toBeTruthy();
    expect(screen.getByRole("link", { name: /はなや 住所未設定（店番 12）/ }).getAttribute("href")).toBe("/admin/field/s1");
    const button = screen.getByRole("button", { name: "この店舗を作る" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    fireEvent.click(screen.getByLabelText("別の店舗なので、新しく作る"));
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
  });
});
