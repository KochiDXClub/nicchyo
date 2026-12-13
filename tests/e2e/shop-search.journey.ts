import { expect, test } from "@playwright/test";

test("商品名で店舗を探し、店舗詳細で商品と価格を確認できる", async ({ page }) => {
  await page.route(/^https?:\/\//, route =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort()
  );
  // MapLibreが地図を描画し終えられるよう、背景タイルは固定の透明画像で返す。
  await page.route("https://*.basemaps.cartocdn.com/**/*.png", route => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=", "base64"),
  }));
  await page.addInitScript(() => localStorage.setItem("nicchyo-map-intro-seen", "1"));
  await page.goto("/map");
  await expect(page.getByRole("region", { name: "Map" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("progressbar", { name: "地図を読み込んでいます" })).toHaveCount(0, { timeout: 30000 });
  await page.getByPlaceholder("お店をさがす").fill("小なす");
  const result = page.getByRole("link", { name: /空色農園/ });
  await expect(result).toBeVisible();
  await expect(page.getByRole("link", { name: /若葉青果/ })).toHaveCount(0);
  await result.click();
  await expect(page).toHaveURL(/\/shops\/1001$/);
  const product = page.getByRole("listitem").filter({ hasText: "青空小なす" });
  await expect(product.getByText("青空小なす", { exact: true })).toBeVisible();
  await expect(product.getByText("¥350", { exact: true })).toBeVisible();
});
