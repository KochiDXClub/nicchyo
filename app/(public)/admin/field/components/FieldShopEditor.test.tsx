import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { FieldShopEditor } from "./FieldShopEditor";

vi.mock("./LocationPicker", () => ({ LocationPicker: () => null }));
vi.mock("next/link", () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/admin/toast", () => ({ showToast: { success: vi.fn(), error: vi.fn() } }));
const readImageSize = vi.hoisted(() => vi.fn(async () => ({ width: 4000, height: 3000 })));
vi.mock("@/lib/image/clientCompression", () => ({
  readImageSize,
  createPanoramaThumbnailFromUrl: async () => new Blob(["t"]),
  createStoreImages: async () => ({ mainBlob: new Blob(["m"]), thumbBlob: new Blob(["t"]) }),
  resizeImageToBlob: async () => new Blob(["p"]),
  STORE_IMAGE_CONFIG: { main: {} },
  imageErrorMessage: (_e: unknown, fallback: string) => fallback,
}));

const baseShop = {
  id: "11111111-1111-4111-8111-111111111111",
  shop_name: "はなや",
  category_id: null,
  category_name: null,
  owner_name: null,
  strength: null,
  style: null,
  main_products: [] as string[],
  main_product_prices: {} as Record<string, number | null>,
  product_images: {} as Record<string, string>,
  business_hours_start: null,
  business_hours_end: null,
  payment_methods: [],
  rain_policy: null,
  sns_instagram: null,
  sns_x: null,
  sns_hp: null,
  shop_image_url: null,
  listing_status: "allowed",
  photo_use_allowed: true,
  listing_consented_on: "2026-10-04",
  listing_consent_note: null,
  store_number: null as number | null,
  chome: null as number | null,
  updated_at: "2026-10-04T00:00:00.000Z",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("FieldShopEditor", () => {
  let currentShop: typeof baseShop = baseShop;
  let storedTranslation: unknown = null;
  let previewGate: Promise<void> | null = null;
  let sharedPlace = false;
  /** 紐づけ前の既存の店番。matched は同じ店番のマーカーがある、unmatched は無い */
  let legacyMode: null | "matched" | "unmatched" = null;
  let legacyPlacement: { storeNumber: number; lat: number; lng: number; district: string | null; marketDate: string } | null = null;
  const calls: { url: string; method: string; body?: unknown }[] = [];

  beforeEach(() => {
    calls.length = 0;
    currentShop = baseShop;
    storedTranslation = null;
    previewGate = null;
    sharedPlace = false;
    legacyMode = null;
    legacyPlacement = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        calls.push({ url, method, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
        if (url.endsWith("/api/admin/shop-translations/preview")) {
          if (previewGate) await previewGate;
          return json({ ok: true, name: "Hanaya", strength: null, style: null, products: {} });
        }
        if (url.endsWith("/translation") && method === "PUT") return json({ ok: true, result: "saved" });
        if (url.endsWith("/translation")) return json({ translation: storedTranslation });
        if (url.endsWith("/product-image")) {
          return json(method === "DELETE" ? { ok: true } : { ok: true, name: "トマト", url: "https://x.supabase.co/tomato.webp" });
        }
        if (url.endsWith("/image")) return json({ ok: true, url: "https://x.supabase.co/img.webp", updated_at: "2026-10-05T00:00:00.000Z" });
        if (url.includes("/api/admin/market-schedule")) return json({ places: [], memberships: [], periods: [], vendors: [], rules: [], overrides: [] });
        if (url.endsWith("/field-memo")) return json({ memo: "", maxLength: 2000 });
        if (url.endsWith("/location") && method === "PUT") return json({ ok: true });
        if (url.endsWith("/location")) {
          if (legacyMode) {
            const legacyLocations = legacyMode === "matched" ? [{ markerId: "m-12", storeNumber: 12, lat: 33.5, lng: 133.5, vendorId: null, vendorName: null }] : [];
            return json({ locations: legacyLocations, current: { markerId: null, storeNumber: 12, lat: 33.5, lng: 133.5, vendorId: null, vendorName: null, recorded: true, source: "pin" }, legacyPlacement });
          }
          const marker = { markerId: "m-12", storeNumber: 12, lat: 33.5, lng: 133.5, vendorId: null, vendorName: null };
          return json({ locations: [marker], current: { ...marker, markerId: "m-12", sharedPlace }, legacyPlacement });
        }
        if (url.includes("/categories")) return json({ categories: [] });
        if (method === "PATCH") return json({ ok: true, updated_at: "2026-10-06T00:00:00.000Z" });
        return json({ shop: currentShop });
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("旧配置の記録を現場での記録と分けて確認できる", async () => {
    legacyPlacement = { storeNumber: 183, lat: 33.56, lng: 133.53, district: "三丁目", marketDate: "2026-11-01" };
    render(<FieldShopEditor shopId={baseShop.id} />);
    expect(await screen.findByText("旧公開マップの配置記録（最新）")).toBeInTheDocument();
    expect(screen.getByText("店番 183・三丁目（記録日 2026-11-01）")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "いまの場所を記録する" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "公開マップを確認（新しいタブ）" })).toHaveAttribute("href", "/map?shop=183");
    expect(screen.queryByRole("button", { name: "この位置を記録" })).not.toBeInTheDocument();
  });

  it("共通の出店場所がある場合は個別の位置を書き換えない", async () => {
    sharedPlace = true;
    render(<FieldShopEditor shopId={baseShop.id} />);
    expect(await screen.findByText("店番 12 の区画を使用しています。")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "いまの場所を記録する" })).not.toBeInTheDocument();
    expect(screen.getByText("丁目は出店場所の共通区画に従います。マップ編集で変更できます。")).toBeInTheDocument();
  });

  it("写真を保存したあとの「内容を保存」は、写真保存で進んだ updated_at を送る（409 にならない）", async () => {
    const { container } = render(<FieldShopEditor shopId={baseShop.id} />);
    const nameInput = (await screen.findByDisplayValue("はなや")) as HTMLInputElement;

    const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    fireEvent.click(await screen.findByRole("button", { name: "この写真を登録" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/image"))).toBe(true));

    fireEvent.change(nameInput, { target: { value: "はなや本店" } });
    fireEvent.click(await screen.findByRole("button", { name: "内容を保存" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    const patch = calls.find((c) => c.method === "PATCH")!;
    expect((patch.body as { updated_at: string }).updated_at).toBe("2026-10-05T00:00:00.000Z");
  });

  it("写真は、種類（普通／全周）を決めてから登録する。普通の写真は種類が「normal」で送られる", async () => {
    const { container } = render(<FieldShopEditor shopId={baseShop.id} />);
    await screen.findByDisplayValue("はなや");

    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
    await screen.findByRole("radiogroup", { name: "写真の種類" });
    // 4:3 の写真は全周として登録できない
    expect((screen.getByRole("radio", { name: "全周カメラ（360°）の写真" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "この写真を登録" }));

    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/image"))).toBe(true));
    expect((calls.find((c) => c.url.endsWith("/image"))!.body as FormData).get("kind")).toBe("normal");
  });

  it("横:縦が 2:1 の写真は全周写真が初期値になり、種類「panorama」で送られる", async () => {
    readImageSize.mockResolvedValueOnce({ width: 4096, height: 2048 });
    const { container } = render(<FieldShopEditor shopId={baseShop.id} />);
    await screen.findByDisplayValue("はなや");

    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "p.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(screen.getByRole("radio", { name: "全周カメラ（360°）の写真" }).getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(screen.getByRole("button", { name: "この写真を登録" }));

    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/image"))).toBe(true));
    expect((calls.find((c) => c.url.endsWith("/image"))!.body as FormData).get("kind")).toBe("panorama");
  });

  it("全周写真を選ぶと、サムネイルにする部分を選ぶ枠が出る。普通の写真では出ない", async () => {
    readImageSize.mockResolvedValueOnce({ width: 4096, height: 2048 });
    const { container } = render(<FieldShopEditor shopId={baseShop.id} />);
    await screen.findByDisplayValue("はなや");

    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "p.jpg", { type: "image/jpeg" })] } });

    await screen.findByRole("slider", { name: "サムネイルにする部分" });
    fireEvent.click(screen.getByRole("radio", { name: "普通の写真" }));
    expect(screen.queryByRole("slider", { name: "サムネイルにする部分" })).toBeNull();
  });

  it("登録済みの全周写真は、サムネイルの切り取り位置だけを直して保存できる（メインは送らない）", async () => {
    currentShop = { ...baseShop, shop_image_url: "https://x.supabase.co/storage/store-main.webp?v=1", shop_image_kind: "panorama" } as unknown as typeof baseShop;
    render(<FieldShopEditor shopId={baseShop.id} />);

    fireEvent.click(await screen.findByRole("button", { name: "サムネイルの切り取り位置を変える" }));
    fireEvent.keyDown(screen.getByRole("slider", { name: "サムネイルにする部分" }), { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "この位置で保存" }));

    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/image"))).toBe(true));
    const form = calls.find((c) => c.url.endsWith("/image"))!.body as FormData;
    expect(form.get("thumb")).toBeInstanceOf(Blob);
    expect(form.has("main")).toBe(false);
    await waitFor(() => expect(screen.queryByRole("slider")).toBeNull());
  });

  it("写真は「撮る」（カメラ）と「選ぶ」（端末の写真）の別の入口にする", async () => {
    const { container } = render(<FieldShopEditor shopId={baseShop.id} />);
    await screen.findByDisplayValue("はなや");
    expect(screen.getByText("写真を撮る")).toBeTruthy();
    expect(screen.getByText("写真を選ぶ")).toBeTruthy();
    const inputs = [...container.querySelectorAll('input[type="file"]')];
    expect(inputs.map((i) => i.getAttribute("capture"))).toEqual(["environment", null]);
  });

  it("保存済みの商品には写真を登録できる。商品名と写真をサーバーに送る", async () => {
    currentShop = { ...baseShop, main_products: ["トマト"], main_product_prices: { トマト: 300 } };
    render(<FieldShopEditor shopId={baseShop.id} />);
    const input = (await screen.findByLabelText("トマトの写真を選ぶ")) as HTMLInputElement;
    expect(input.disabled).toBe(false);

    fireEvent.change(input, { target: { files: [new File(["x"], "t.jpg", { type: "image/jpeg" })] } });

    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/product-image"))).toBe(true));
    const post = calls.find((c) => c.url.endsWith("/product-image"))!;
    expect(post.method).toBe("POST");
    expect((post.body as FormData).get("name")).toBe("トマト");
    expect(await screen.findByLabelText("トマトの写真を変える")).toBeTruthy();
  });

  it("まだ保存していない商品や、写真の許可がない店舗では、写真を登録できない", async () => {
    currentShop = { ...baseShop, main_products: ["トマト"], main_product_prices: {} };
    const { unmount } = render(<FieldShopEditor shopId={baseShop.id} />);
    await screen.findByLabelText("トマトの写真を選ぶ");
    fireEvent.click(screen.getByRole("button", { name: "＋ 商品を追加" }));
    const inputs = [...document.querySelectorAll<HTMLInputElement>('input[type="file"][aria-label$="の写真を選ぶ"]')];
    expect(inputs.map((i) => i.disabled)).toEqual([false, true]);
    unmount();

    currentShop = { ...baseShop, main_products: ["トマト"], photo_use_allowed: false };
    render(<FieldShopEditor shopId={baseShop.id} />);
    expect(((await screen.findByLabelText("トマトの写真を選ぶ")) as HTMLInputElement).disabled).toBe(true);
  });

  it("商品の写真を外すと、DELETE で商品名を送る", async () => {
    currentShop = { ...baseShop, main_products: ["トマト"], product_images: { トマト: "https://x.supabase.co/tomato.webp" } };
    render(<FieldShopEditor shopId={baseShop.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "トマトの写真を外す" }));

    await waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
    expect(calls.find((c) => c.method === "DELETE")!.body).toEqual({ name: "トマト" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "トマトの写真を外す" })).toBeNull());
  });

  it("丁目は、位置が未記録でも選べる", async () => {
    render(<FieldShopEditor shopId={baseShop.id} />);
    await screen.findByDisplayValue("はなや");
    expect((screen.getByLabelText("日曜市の丁目") as HTMLSelectElement).disabled).toBe(false);
  });

  it("丁目は、変えたときだけ保存に送る（開いただけの保存では送らない）", async () => {
    currentShop = { ...baseShop, store_number: 12, chome: 3 };
    render(<FieldShopEditor shopId={baseShop.id} />);
    const nameInput = (await screen.findByDisplayValue("はなや")) as HTMLInputElement;
    const select = screen.getByLabelText("日曜市の丁目") as HTMLSelectElement;
    expect(select.value).toBe("3");

    fireEvent.change(nameInput, { target: { value: "はなや本店" } });
    fireEvent.click(await screen.findByRole("button", { name: "内容を保存" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PATCH")!.body).not.toHaveProperty("chome");

    fireEvent.change(screen.getByLabelText("日曜市の丁目"), { target: { value: "5" } });
    fireEvent.click(await screen.findByRole("button", { name: "内容を保存" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(2));
    expect(calls.filter((c) => c.method === "PATCH")[1].body).toMatchObject({ chome: 5 });
  });

  it("「いまの場所を記録する」で、現在地をそのまま記録する（地図に指さなくてよい）", async () => {
    const getCurrentPosition = vi.fn((ok: (p: unknown) => void) => ok({ coords: { latitude: 33.5614, longitude: 133.538, accuracy: 8.4 } }));
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    render(<FieldShopEditor shopId={baseShop.id} />);
    await screen.findByDisplayValue("はなや");

    fireEvent.click(screen.getByRole("button", { name: "いまの場所を記録する" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.method === "PUT")!.body).toMatchObject({ lat: 33.5614, lng: 133.538, source: "gps", accuracyM: 8 });
    await waitFor(() => expect(screen.getByText(/現在地（誤差 約8m）/)).toBeTruthy());
    // 地図は開かなくてよい
    expect(screen.queryByRole("button", { name: "この位置を記録" })).toBeNull();
  });

  it("現在地の誤差が大きいときは、確かめて、断ったら記録しない", async () => {
    const getCurrentPosition = vi.fn((ok: (p: unknown) => void) => ok({ coords: { latitude: 33.5614, longitude: 133.538, accuracy: 80 } }));
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<FieldShopEditor shopId={baseShop.id} />);
    await screen.findByDisplayValue("はなや");

    fireEvent.click(screen.getByRole("button", { name: "いまの場所を記録する" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
    confirm.mockRestore();
  });

  it("マーカーに紐づいていない既存の店番は、位置を保存しても消えない（同じ店番のマーカーが無いとき）", async () => {
    legacyMode = "unmatched";
    render(<FieldShopEditor shopId={baseShop.id} />);
    expect(await screen.findByRole("option", { name: "店番 12（マーカー未紐づけ）" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "地図で位置を直す（任意）" }));
    fireEvent.click(screen.getByRole("button", { name: "この位置を記録" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.method === "PUT")!.body).toMatchObject({ markerId: null, storeNumber: 12 });
  });

  it("同じ店番のマーカーが一つあれば、既存の店番を持つ店をそのマーカーに選んでおく", async () => {
    legacyMode = "matched";
    render(<FieldShopEditor shopId={baseShop.id} />);
    await waitFor(() => expect(screen.getByDisplayValue("店番 12")).toBeTruthy());
    expect((screen.getByDisplayValue("店番 12") as HTMLSelectElement).value).toBe("m-12");
    fireEvent.click(screen.getByRole("button", { name: "地図で位置を直す（任意）" }));
    fireEvent.click(screen.getByRole("button", { name: "この位置を記録" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.method === "PUT")!.body).toMatchObject({ markerId: "m-12", storeNumber: 12 });
  });

  it("位置の保存に成功しても、未保存のフォーム入力は消えない", async () => {
    render(<FieldShopEditor shopId={baseShop.id} />);
    const nameInput = (await screen.findByDisplayValue("はなや")) as HTMLInputElement;
    await waitFor(() => expect(screen.getByDisplayValue("店番 12")).toBeTruthy());

    fireEvent.change(nameInput, { target: { value: "はなや本店" } });
    fireEvent.click(screen.getByRole("button", { name: "地図で位置を直す（任意）" }));
    fireEvent.click(screen.getByRole("button", { name: "この位置を記録" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    await waitFor(() => expect(screen.getByText(/記録済み: 店番 12/)).toBeTruthy());

    expect((screen.getByDisplayValue("はなや本店") as HTMLInputElement).value).toBe("はなや本店");
    expect(screen.getByRole("button", { name: "内容を保存" })).toBeTruthy();
  });
  describe("英語版", () => {
    it("AIの訳を見て直し、「内容を保存」で日本語（PATCH）のあとに英語版（PUT）を保存する", async () => {
      render(<FieldShopEditor shopId={baseShop.id} />);
      await screen.findByDisplayValue("はなや");
      fireEvent.click(screen.getByRole("button", { name: "AIで英語に翻訳する" }));
      const nameEn = (await screen.findByDisplayValue("Hanaya")) as HTMLInputElement;
      expect(calls.find((c) => c.url.endsWith("/preview"))?.body).toMatchObject({ name: "はなや" });
      expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/translation"))).toBe(false);

      fireEvent.change(nameEn, { target: { value: "Hana-ya" } });
      fireEvent.click(screen.getByRole("button", { name: "内容を保存" }));
      await waitFor(() => expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/translation"))).toBe(true));

      const order = calls.filter((c) => (c.method === "PATCH" || c.method === "PUT") && !c.url.endsWith("/location")).map((c) => c.method);
      expect(order).toEqual(["PATCH", "PUT"]);
      expect(calls.find((c) => c.method === "PUT" && c.url.endsWith("/translation"))?.body).toMatchObject({ name: "Hana-ya", stale: false, sourceUpdatedAt: "2026-10-06T00:00:00.000Z" });
    });

    it("訳したあとに日本語を直し、警告を承知で保存しても、英語版は「確認していない」印つき（stale: true）で保存する", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      render(<FieldShopEditor shopId={baseShop.id} />);
      const nameInput = await screen.findByDisplayValue("はなや");
      fireEvent.click(screen.getByRole("button", { name: "AIで英語に翻訳する" }));
      await screen.findByDisplayValue("Hanaya");
      fireEvent.change(nameInput, { target: { value: "はなや本店" } });
      fireEvent.click(screen.getByRole("button", { name: "内容を保存" }));
      await waitFor(() => expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/translation"))).toBe(true));
      expect(calls.find((c) => c.method === "PUT" && c.url.endsWith("/translation"))?.body).toMatchObject({ stale: true });
      confirm.mockRestore();
    });

    it("自動翻訳のままの英語版は、「この英語でよい」で確認済みにして保存できる（編集しなくてよい）", async () => {
      storedTranslation = { translation: { name: "Hanaya", strength: null, style: null, products: {} }, status: "auto", stale: false };
      render(<FieldShopEditor shopId={baseShop.id} />);
      await screen.findByDisplayValue("Hanaya");
      fireEvent.click(screen.getByRole("button", { name: "この英語でよい（確認済みにする）" }));
      fireEvent.click(screen.getByRole("button", { name: "内容を保存" }));
      await waitFor(() => expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/translation"))).toBe(true));
      expect(calls.find((c) => c.method === "PUT" && c.url.endsWith("/translation"))?.body).toMatchObject({ name: "Hanaya", stale: false });
    });

    it("翻訳している間は「内容を保存」を押せない（翻訳の結果が保存後の読み直しで消えないように）", async () => {
      let release!: () => void;
      previewGate = new Promise<void>((resolve) => (release = resolve));
      render(<FieldShopEditor shopId={baseShop.id} />);
      const nameInput = await screen.findByDisplayValue("はなや");
      fireEvent.change(nameInput, { target: { value: "はなや本店" } });
      fireEvent.click(screen.getByRole("button", { name: "AIで英語に翻訳する" }));
      await waitFor(() => expect((screen.getByRole("button", { name: "内容を保存" }) as HTMLButtonElement).disabled).toBe(true));
      release();
      await screen.findByDisplayValue("Hanaya");
      await waitFor(() => expect((screen.getByRole("button", { name: "内容を保存" }) as HTMLButtonElement).disabled).toBe(false));
    });

    it("保存している間は、英語の入力欄を操作できない（保存後の読み直しで入力が消えないように）", async () => {
      storedTranslation = { translation: { name: "Hanaya", strength: null, style: null, products: {} }, status: "reviewed", stale: false };
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const base = globalThis.fetch;
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      render(<FieldShopEditor shopId={baseShop.id} />);
      const nameInput = await screen.findByDisplayValue("はなや");
      const nameEn = (await screen.findByDisplayValue("Hanaya")) as HTMLInputElement;
      fireEvent.change(nameInput, { target: { value: "はなや本店" } });
      vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if ((init?.method ?? "GET") === "PATCH") await gate;
        return (base as typeof fetch)(url, init);
      }));
      fireEvent.click(screen.getByRole("button", { name: "内容を保存" }));
      await waitFor(() => expect(nameEn.disabled).toBe(true));
      release();
      await waitFor(() => expect(nameEn.disabled).toBe(false));
      confirm.mockRestore();
    });

    it("保存済みの英語版は読み込んで表示する。日本語が変わっていたら（stale）知らせる", async () => {
      storedTranslation = { translation: { name: "Hanaya", strength: null, style: null, products: {} }, status: "reviewed", stale: true };
      render(<FieldShopEditor shopId={baseShop.id} />);
      expect(await screen.findByDisplayValue("Hanaya")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toContain("日本語を変更しました");
    });

    it("英語版を作らなければ、英語版は保存しない（PUT しない）", async () => {
      render(<FieldShopEditor shopId={baseShop.id} />);
      const nameInput = await screen.findByDisplayValue("はなや");
      fireEvent.change(nameInput, { target: { value: "はなや本店" } });
      fireEvent.click(screen.getByRole("button", { name: "内容を保存" }));
      await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
      expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/translation"))).toBe(false);
    });
  });
});
