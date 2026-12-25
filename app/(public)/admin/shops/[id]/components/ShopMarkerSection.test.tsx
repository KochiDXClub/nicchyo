import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShopMarkerSection } from "./ShopMarkerSection";

function stub(body: unknown, ok = true) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500, headers: { "Content-Type": "application/json" } })));
}

describe("ShopMarkerSection", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("紐づいている出店位置の番号を読み取りで表示する（編集の入力は出さない）", async () => {
    stub({ current: { markerId: "m-1", markerNumber: 21, recorded: true } });
    render(<ShopMarkerSection vendorId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText("出店位置 21 に紐づいています。")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("出店位置の番号（su005 形式）と紐づいた丁目を表示する", async () => {
    stub({ current: { markerId: "m-1", markerNumber: 5, markerCode: "su005", district: "三丁目", recorded: true } });
    render(<ShopMarkerSection vendorId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText("出店位置 su005（三丁目） に紐づいています。")).toBeInTheDocument();
  });

  it("紐づけが無いときは、その旨を表示する", async () => {
    stub({ current: null });
    render(<ShopMarkerSection vendorId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText("出店位置は未登録です。")).toBeInTheDocument();
  });

  it("取得に失敗したらエラーを出す", async () => {
    stub({ error: "x" }, false);
    render(<ShopMarkerSection vendorId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText("紐づけを取得できませんでした")).toBeInTheDocument();
  });
});
