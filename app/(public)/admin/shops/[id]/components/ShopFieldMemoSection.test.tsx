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
});
