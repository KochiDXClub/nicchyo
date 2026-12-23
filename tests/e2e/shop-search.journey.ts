import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }, testInfo) => {
  const whileLoading = testInfo.tags.includes("@while-loading");
  await page.route(/^https?:\/\//, route =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort()
  );
  // MapLibreが地図を描画し終えられるよう、背景タイルは固定の透明画像で返す。
  await page.route("https://*.basemaps.cartocdn.com/**/*.png", route => whileLoading ? new Promise<void>(resolve => {
    // 応答を解放する前でも、検索から詳細のページまで進めることを確認する。
    page.once("close", () => resolve());
  }) : route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=", "base64"),
  }));
  await page.addInitScript(() => {
    localStorage.setItem("nicchyo-map-intro-seen", "1");
    localStorage.setItem("nicchyo-favorite-shops", "[1001]");
  });
  await page.goto("/map");
  await expect(page.getByRole("region", { name: "Map" })).toBeVisible({ timeout: 30000 });
  if (!whileLoading) {
    await expect(page.getByRole("progressbar", { name: "地図を読み込んでいます" })).toHaveCount(0, { timeout: 30000 });
  }
});

test("商品名で店舗を探し、店舗詳細で商品と価格を確認できる", async ({ page }) => {
  await page.getByPlaceholder("お店をさがす").fill("小なす");
  const result = page.getByRole("link", { name: /空色農園/ });
  await expect(result).toBeVisible();
  await expect(page.getByRole("link", { name: /若葉青果/ })).toHaveCount(0);
  await result.click();
  await expect(page).toHaveURL(/\/shops\/1001$/, { timeout: 25000 });
  const product = page.getByRole("listitem").filter({ hasText: "青空小なす" });
  await expect(product.getByText("青空小なす", { exact: true })).toBeVisible();
  await expect(product.getByText("¥350", { exact: true })).toBeVisible();
});

test("地図の検索結果をキーボードで順にたどり店舗詳細を開ける", async ({ page }) => {
  const search = page.getByRole("textbox", { name: "お店をさがす" });
  const clear = page.getByRole("button", { name: "検索をクリア" });
  const result = page.getByRole("link", { name: /空色農園/ });

  // IME の確定入力に相当する文字列を入れ、操作はポインターに頼らない。
  await search.focus();
  await page.keyboard.insertText("小なす");
  await expect(result).toBeVisible();
  await expect(page.getByRole("link", { name: /若葉青果/ })).toHaveCount(0);

  await page.keyboard.press("Tab");
  await expect(clear).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(result).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/shops\/1001$/, { timeout: 25000 });
  await expect(page.getByRole("listitem").filter({ hasText: "青空小なす" })
    .getByText("¥350", { exact: true })).toBeVisible();
});

test.describe("タッチ端末での検索欄", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("入力欄の内側ではなく丸い検索バーにフォーカス枠が出る", async ({ page }) => {
    const search = page.getByRole("textbox", { name: "お店をさがす" });
    const searchBar = page.locator(".map-search-entrance");
    await expect(searchBar).toHaveCSS("outline-style", "none");

    await search.tap();
    await expect(search).toBeFocused();
    await expect(search).toHaveCSS("outline-style", "none");
    await expect(search).toHaveCSS("box-shadow", "none");
    await expect(searchBar).toHaveCSS("outline-style", "solid");
    await expect(searchBar).toHaveCSS("outline-width", "2px");
    expect(await searchBar.evaluate((element) => Number.parseFloat(getComputedStyle(element).borderTopLeftRadius))).toBeGreaterThan(0);

    await search.fill("小なす");
    await expect(page.getByRole("link", { name: /空色農園/ })).toBeVisible();
    const clear = page.getByRole("button", { name: "検索をクリア" });
    await clear.focus();
    await expect(clear).toBeFocused();
    await expect(searchBar).toHaveCSS("outline-style", "none");
  });
});

test("320px・390pxで検索とカテゴリ操作のタップ領域を確保する", async ({ page }) => {
  const search = page.getByPlaceholder("お店をさがす");
  const category = page.getByRole("button", { name: "カテゴリーで絞る" });
  const outing = page.getByRole("button", { name: "トイレを探す" });
  const favorite = page.getByRole("button", { name: /お気に入り/ }).filter({ hasText: "1" });
  const selectedLabel = "生活雑貨と手づくりの道具・アクセサリー";
  const clear = page.getByRole("button", { name: `${selectedLabel}の絞り込みを解除` });

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const mapControlBox = async (control: typeof search) => {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      if (!box) throw new Error("地図の操作ボタンの位置を測定できません");
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      return box;
    };

    await mapControlBox(search);
    const categoryBox = await mapControlBox(category);
    const outingBox = await mapControlBox(outing);
    expect(Math.abs(categoryBox.y - outingBox.y)).toBeLessThan(3);
    await mapControlBox(favorite);

    await category.click();
    await page.getByRole("dialog", { name: "カテゴリーで絞る" })
      .getByRole("button", { name: selectedLabel }).click();
    const clearBox = await mapControlBox(clear);
    const selectedOutingBox = await mapControlBox(outing);
    expect(Math.abs(clearBox.y - selectedOutingBox.y)).toBeLessThan(4);
    await mapControlBox(favorite);
    await mapControlBox(page.getByRole("button", { name: "検索をクリア" }));
    await clear.click();
    await expect(category).toBeVisible();
  }
  await outing.click();
  await expect(page.getByRole("region", { name: "お手洗いの候補" })).toBeVisible();
});

test("トイレ検索はお手洗いだけを表示し、パネルを閉じると元の検索を復元する", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const search = page.getByRole("textbox", { name: "お店をさがす" });
  const launcher = page.getByRole("button", { name: "トイレを探す" });
  const panel = page.getByRole("region", { name: "お手洗いの候補" });
  const close = panel.getByRole("button", { name: "お手洗いパネルを閉じる" });
  await search.fill("小なす");
  await expect(page.getByRole("link", { name: /空色農園/ })).toBeVisible();

  await launcher.click();
  await expect(page.getByRole("region", { name: "Map" })).toBeVisible();
  await expect(page.getByRole("group", { name: "地図の検索と絞り込み" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /空色農園/ })).toHaveCount(0);
  await expect(close).toBeFocused();
  const closeBox = await close.boundingBox();
  expect(closeBox?.width).toBeGreaterThanOrEqual(44);
  expect(closeBox?.height).toBeGreaterThanOrEqual(44);
  expect(closeBox?.x).toBeGreaterThan(300);
  expect(closeBox?.y).toBeGreaterThan(400);
  await expect(panel.getByRole("group", { name: "施設の種類" })).toHaveCount(0);
  await expect(panel.getByText(/試験用の休憩所|試験用の電停|試験用の観光地/)).toHaveCount(0);
  await panel.getByRole("button", { name: /試験用のお手洗い.*詳しい場所/ }).click();
  const detail = page.getByRole("dialog", { name: "試験用のお手洗い" });
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: /一覧に戻る/ }).click();
  await close.click();
  await expect(launcher).toBeFocused();
  await expect(search).toHaveValue("小なす");
  await expect(page.getByRole("link", { name: /空色農園/ })).toBeVisible();
});

test("背景タイルを待たず商品検索から店舗詳細を開ける", { tag: "@while-loading" }, async ({ page }) => {
  const loading = page.getByRole("progressbar", { name: "地図を読み込んでいます" });
  await expect(loading).toBeVisible();
  await page.getByRole("textbox", { name: "お店をさがす" }).click();
  await page.getByRole("textbox", { name: "お店をさがす" }).fill("小なす");
  const result = page.getByRole("link", { name: /空色農園/ });
  await expect(result).toBeVisible();
  await expect(loading).toBeVisible();
  await result.click();
  await expect(page).toHaveURL(/\/shops\/1001$/, { timeout: 25000 });
});

test("検索欄の演出は動きを減らす設定で無効になり、どちらでも入力できる", async ({ page }) => {
  const search = page.getByRole("textbox", { name: "お店をさがす" });
  const shell = page.locator(".map-search-entrance");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(shell).toHaveCSS("animation-duration", "0.14s");
  await search.click();
  await search.fill("小なす");
  await expect(page.getByRole("link", { name: /空色農園/ })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(shell).toHaveCSS("animation-name", "none");
  await search.fill("春キャベツ");
  await expect(page.getByRole("link", { name: /若葉青果/ })).toBeVisible();
});

test.describe("スマホの地図バナーの出店確認", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("アイコンをタップしたときだけ出店確認の説明を開く", async ({ page }) => {
    let requested = false;
    await page.route("**/api/shops/attendance?*", async (route) => {
      const params = new URL(route.request().url()).searchParams;
      requested = params.get("vendorId") === "vendor-attendance" && params.get("marketId") === "market-a";
      await route.fulfill({ json: {
        attendance: { date: "2026-12-27", marketName: "日曜市", status: "confirmed", marketClosed: false },
      } });
    });
    await page.goto("/map?shop=1003");
    const icon = page.getByRole("button", { name: /出店予定です（お店が確認）/ });
    await expect(icon).toBeVisible({ timeout: 25000 });
    const popupId = await icon.getAttribute("aria-controls");
    expect(popupId).toBeTruthy();
    const popup = page.locator(`[id="${popupId}"]`);
    expect(requested).toBe(true);
    expect(await icon.textContent()).toBe("");
    expect((await icon.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(popup).toBeHidden();
    await icon.tap();
    await expect(popup).toBeVisible();
    await expect(popup).toContainText("出店予定です（お店が確認）");
    await expect(popup).toBeInViewport();
    await expect(page).toHaveURL(/\/map\?shop=1003$/);
    await icon.tap();
    await expect(popup).toBeHidden();
  });
});

for (const overVenue of [true, false]) {
  test(`初めてのトイレ検索: ${overVenue ? "会場近くは経路をすぐ表示" : "遠方は案内せず会場周辺の施設のみ"}`, async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({latitude: overVenue ? 33.5605 : 33.76, longitude: 133.5347, accuracy: 5});
    await page.getByRole("button", { name: "トイレを探す" }).click();
    const finder = page.getByRole("region", { name: "お手洗いの候補" });
    await expect(finder.getByText("試験用のお手洗い")).toBeVisible();
    const tracking = finder.getByRole("button", { name: "現在地を追いながら案内" });
    if (overVenue) {
      await expect(finder.getByText(/現在地から徒歩 約\d+分/)).toBeVisible({ timeout: 20000 });
      await expect(finder.getByText(/まず .*へ/)).toBeVisible();
      await expect(tracking).toBeVisible();
      await expect(page.getByRole("button", { name: "案内をやめる" })).toHaveCount(0);
    } else {
      await expect(finder.getByText(/現在地は会場から離れている/)).toBeVisible();
      await expect(tracking).toHaveCount(0);
      await finder.getByRole("button", { name: /試験用のお手洗い.*詳しい場所/ }).click();
      await expect(page.getByRole("dialog", { name: "試験用のお手洗い" }).getByRole("button", { name: "ここへ案内" })).toBeDisabled();
    }
  });
}

test("案内中に測位の精度が落ちても理由が見え、位置が戻ると再開する", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["geolocation"]);
  const fix = { latitude: 33.5605, longitude: 133.5347 };
  await context.setGeolocation({ ...fix, accuracy: 5 });
  await page.getByRole("button", { name: "トイレを探す" }).click();
  await page.getByRole("button", { name: "現在地を追いながら案内" }).click({ timeout: 20000 });
  const stop = page.getByRole("button", { name: "案内をやめる" });
  await expect(stop).toBeVisible();
  await context.setGeolocation({ ...fix, accuracy: 180 });
  await expect(page.getByText("案内を一時停止中")).toBeVisible();
  await expect(page.getByText(/正確に確認できるまで/)).toBeVisible();
  await expect(stop).toBeVisible();
  await context.setGeolocation({ ...fix, accuracy: 8 });
  await expect(page.getByText("案内を一時停止中")).toHaveCount(0);
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(page.getByText(/現在地から徒歩 約/)).toBeVisible();
});


test("管理者の地図ナビはPC幅で全ボタンを枠内に収め、検索欄と重ならない", async ({ page, context }) => {
  // ローカル fixture がこのトークンで管理者を返す。実環境の認証や権限変更は不要。
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    sub: "00000000-0000-4000-8000-000000000001", aud: "authenticated", exp: expiry,
  })}.fixture-admin`;
  await context.addCookies([{
    name: "sb-127-auth-token",
    value: "base64-" + encode({
      access_token: token, refresh_token: "fixture-refresh", expires_at: expiry,
      expires_in: 3600, token_type: "bearer",
    }),
    url: "http://127.0.0.1:3114",
  }]);
  await page.reload();
  const nav = page.locator("nav.navigation-bar");
  const search = page.getByRole("group", { name: "地図の検索と絞り込み" });
  const admin = nav.getByRole("link", { name: "管理" });
  await expect(admin).toHaveAttribute("href", "/admin/dashboard");
  await expect(nav.getByRole("link", { name: "高知市" })).toHaveAttribute("href", "/city");

  for (const width of [1024, 1280, 1920, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(nav).toBeVisible();
    const frame = await nav.boundingBox();
    const searchFrame = await search.boundingBox();
    if (!frame || !searchFrame) throw new Error("ナビ・検索欄の位置を測定できません");
    const actions = nav.locator("a, button");
    await expect(actions).toHaveCount(5);
    for (const action of await actions.all()) {
      const box = await action.boundingBox();
      if (!box) throw new Error("ナビボタンの位置を測定できません");
      expect(box.x).toBeGreaterThanOrEqual(frame.x - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    if (width >= 1024) {
      expect(frame.x).toBeGreaterThan(searchFrame.x + searchFrame.width);
    } else {
      expect(frame.y).toBeGreaterThan(searchFrame.y + searchFrame.height);
    }
  }
  await page.setViewportSize({ width: 1024, height: 800 });
  const menu = nav.getByRole("button", { name: "メニューを開く" });
  await menu.click();
  await expect(page.getByRole("dialog", { name: "メニュー" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "メニュー" })).toHaveCount(0);
});
