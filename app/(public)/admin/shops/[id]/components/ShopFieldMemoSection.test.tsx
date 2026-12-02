import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShopFieldMemoSection } from "./ShopFieldMemoSection";

function stubMemo(body: unknown, ok = true) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500, headers: { "Content-Type": "application/json" } })));
}

describe("ShopFieldMemoSection", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("メモを読み取り専用で表示する", async () => {
    stubMemo({ memo: "駐車場側の角", maxLength: 2000 });
    render(<ShopFieldMemoSection vendorId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText("駐車場側の角")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("メモが無いときは、その旨を表示する", async () => {
    stubMemo({ memo: "", maxLength: 2000 });
    render(<ShopFieldMemoSection vendorId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText("メモはありません")).toBeInTheDocument();
  });

  it("取得に失敗したらエラーを出す", async () => {
    stubMemo({ error: "x" }, false);
    render(<ShopFieldMemoSection vendorId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText("メモを取得できませんでした")).toBeInTheDocument();
  });

  it("店舗が変わったら、前の店舗のエラーを残さず新しい店舗のメモを出す", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.includes("/33333333-")
        ? new Response(JSON.stringify({ memo: "新しい店のメモ" }), { status: 200, headers: { "Content-Type": "application/json" } })
        : new Response("{}", { status: 500 }),
    ));
    const { rerender } = render(<ShopFieldMemoSection vendorId="22222222-2222-4222-8222-222222222222" />);
    expect(await screen.findByText("メモを取得できませんでした")).toBeInTheDocument();
    rerender(<ShopFieldMemoSection vendorId="33333333-3333-4333-8333-333333333333" />);
    expect(await screen.findByText("新しい店のメモ")).toBeInTheDocument();
    expect(screen.queryByText("メモを取得できませんでした")).toBeNull();
  });
});
