import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
vi.mock("@/lib/auth/AuthContext", () => ({ useAuth: () => ({ permissions: { isAdmin: true }, isLoading: false }) }));
// 画面は本物の共通部品（AdminPage など）で描く。サイドバーを含む外枠（AdminLayout）だけ外す
vi.mock("@/components/admin/AdminLayout", () => ({ AdminLayout: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/market-schedule", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./components/SchedulePointPicker", () => ({ SchedulePointPicker: ({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) => <button type="button" onClick={() => onSelect("p2")}>地図から場所を選ぶ {selected}</button> }));
vi.mock("@/components/admin/ShopPreview", () => ({ ShopPreview: () => <div>店舗バナー</div> }));
import MarketSchedulePage from "./page";
beforeEach(() => { window.history.replaceState(null, "", "/admin/market-schedule"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const sunday = { id: "sun", slug: "nichiyo", name: "日曜市", weekday: 0, is_public: true };
const thursday = { id: "thu", slug: "mokuyo", name: "木曜市", weekday: 4, is_public: false };
const payload = { enabled: true, market: sunday, markets: [sunday, thursday], places: [{ id: "p", store_number: 1, official_number: 183, branch_number: 1, district: "三丁目", place_name: null }], vendors: [{ id: "v1", shop_name: "店A" }, { id: "v2", shop_name: "店B" }], memberships: [{ id: "m1", location_id: "p", vendor_id: "v1", vendor_number: 1 }], periods: [{ id: "period", membership_id: "m1", starts_on: "2020-01-01", ends_on: null }], rules: [{ id: "rule", membership_id: "m1", period_id: "period", cadence: "weekly", starts_on: "2020-01-05", ends_on: null, anchor_on: null, month_weeks: null }], overrides: [] };
describe("出店予定管理", () => {
  it("場所別に直近の予定を表示し、店舗名からバナーを開ける", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })));
    render(<MarketSchedulePage />);
    expect((await screen.findByRole("combobox", { name: "場所を選ぶ" }) as HTMLInputElement).value).toContain("183-1");
    expect(await screen.findByText("直近の予定")).toBeTruthy();
    expect(screen.getAllByText("店A").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "店舗1：店A" }));
    expect(screen.getByText("店舗バナー")).toBeTruthy();
  });
  it("地図と一覧の選択が連動し、別の場所の店舗を表示する", async () => {
    const places = [...payload.places, { id: "p2", store_number: 2, official_number: 184, branch_number: null, district: "三丁目", place_name: null }];
    const memberships = [...payload.memberships, { id: "m2", location_id: "p2", vendor_id: "v2", vendor_number: 1 }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ...payload, places, memberships }), { status: 200 })));
    render(<MarketSchedulePage />);
    const [select] = await screen.findAllByRole("combobox", { name: /の出店変更/ });
    fireEvent.change(select, { target: { value: "closed" } });
    expect(select).toHaveValue("closed");
    fireEvent.click(await screen.findByRole("button", { name: "地図から場所を選ぶ p" }));
    expect(screen.getAllByRole("combobox", { name: /の出店変更/ })[0]).toHaveValue("rule");
    expect((screen.getByLabelText("場所を選ぶ") as HTMLInputElement).value).toContain("184");
    expect(screen.getByRole("button", { name: "店舗1：店B" })).toBeTruthy();
    fireEvent.focus(screen.getByLabelText("場所を選ぶ"));
    fireEvent.mouseDown(screen.getByRole("option", { name: /183-1/ }));
    expect(screen.getByRole("button", { name: "地図から場所を選ぶ p" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "店舗1：店A" })).toBeTruthy();
  });
  it("住所のない場所は、出店位置の番号（su001 形式）で区画を示す", async () => {
    const places = [{ id: "p", store_number: 1, marker_code: "su001", official_number: null, branch_number: null, district: null, place_name: null }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ...payload, places }), { status: 200 })));
    render(<MarketSchedulePage />);
    fireEvent.focus(await screen.findByLabelText("場所を選ぶ"));
    expect(await screen.findByRole("option", { name: /区画 su001/ })).toBeTruthy();
  });
  it("同じ場所の別店舗登録は確認を取り、確認後の件数を送る", async () => {
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method) return new Response(JSON.stringify(payload), { status: 200 });
      const body = JSON.parse(String(init.body)); calls.push(body);
      return body.confirmed ? new Response(JSON.stringify({ ok: true }), { status: 200 }) : new Response(JSON.stringify({ error: "別の店舗があります", needsConfirmation: true, count: 1 }), { status: 409 });
    }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<MarketSchedulePage />);
    const vendorInput = (await screen.findAllByRole("combobox", { name: "店舗" }))[0];
    fireEvent.focus(vendorInput);
    fireEvent.mouseDown(screen.getByRole("option", { name: "店B" }));
    fireEvent.click(screen.getByRole("button", { name: "場所に登録" }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(calls[1]).toMatchObject({ confirmed: true, seenCount: 1 });
  });
  it("日付別の例外は候補を選ぶだけでは書き込まず、保存操作で初めて反映する", async () => {
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method) return new Response(JSON.stringify(payload));
      calls.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ ok: true }));
    }));
    render(<MarketSchedulePage />);
    const [select] = await screen.findAllByRole("combobox", { name: /の出店変更/ });
    const [save] = screen.getAllByRole("button", { name: /の出店変更を保存/ });
    expect(save).toBeDisabled();
    fireEvent.change(select, { target: { value: "closed" } });
    expect(save).toBeEnabled();
    expect(calls).toHaveLength(0);
    fireEvent.click(save);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      action: "override", locationId: "p", membershipId: null, mode: "set", expected: null,
    });
    expect(save).toHaveAccessibleName(`${calls[0].date} の出店変更を保存`);
  });
  const thursdayPayload = {
    ...payload, enabled: false, market: thursday,
    places: [{ id: "tp", store_number: 1, marker_code: "mo001", official_number: null, branch_number: null, district: null, place_name: null }],
    memberships: [{ id: "tm", location_id: "tp", vendor_id: "v2", vendor_number: 1 }],
    periods: [{ id: "tperiod", membership_id: "tm", starts_on: "2020-01-01", ends_on: null }],
    rules: [], marketDays: [],
  };
  it("市を替えると場所・日付・曜日が木曜市に替わり、保存にも木曜市を渡す", async () => {
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method) { calls.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ ok: true })); }
      return new Response(JSON.stringify(url.includes("market=thu") ? thursdayPayload : payload));
    }));
    render(<MarketSchedulePage />);
    fireEvent.change((await screen.findAllByRole("combobox", { name: /の出店変更/ }))[0], { target: { value: "closed" } });
    fireEvent.change(screen.getByRole("combobox", { name: "市" }), { target: { value: "thu" } });
    expect(await screen.findByText(/木曜市は非公開です/)).toBeTruthy();
    expect(screen.queryByText("店A")).toBeNull();
    expect(screen.getByText(/開始日は木曜日を指定します/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "出店予定を公開" })).toBeNull();
    expect(new URLSearchParams(window.location.search).get("market")).toBe("thu");
    const [select] = screen.getAllByRole("combobox", { name: /の出店変更/ });
    expect(select).toHaveValue("rule");
    fireEvent.change(select, { target: { value: "tm" } });
    fireEvent.click(screen.getAllByRole("button", { name: /の出店変更を保存/ })[0]);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ marketId: "thu", locationId: "tp", membershipId: "tm" });
    expect(new Date(`${calls[0].date}T00:00:00Z`).getUTCDay()).toBe(4);
  });
  it("切り替え前の市の応答が遅れて届いても、選んだ市の表示を上書きしない", async () => {
    let late = (_: Response) => {};
    let first = true;
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url.includes("market=thu")) return Promise.resolve(new Response(JSON.stringify(thursdayPayload)));
      if (first || !url.includes("market=sun")) { first = false; return Promise.resolve(new Response(JSON.stringify(payload))); }
      return new Promise<Response>((resolve) => { late = resolve; });
    }));
    render(<MarketSchedulePage />);
    const market = await screen.findByRole("combobox", { name: "市" });
    fireEvent.change(market, { target: { value: "thu" } });
    await screen.findByText(/木曜市は非公開です/);
    fireEvent.change(market, { target: { value: "sun" } });
    fireEvent.change(market, { target: { value: "thu" } });
    await screen.findByText(/木曜市は非公開です/);
    late(new Response(JSON.stringify(payload)));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(market).toHaveValue("thu");
    expect(screen.getByText(/木曜市は非公開です/)).toBeTruthy();
    expect(screen.queryByText("店A")).toBeNull();
  });
});
