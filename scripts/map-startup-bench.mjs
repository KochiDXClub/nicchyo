// 例: node scripts/map-startup-bench.mjs --baseline https://OLD/map --candidate https://NEW/map --runs 3
// --style-delay-ms 4000 は外部の style / TileJSON だけに固定遅延を入れる比較（実環境とは別の値）。
import { chromium } from "playwright";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  baseline: { type: "string" },
  candidate: { type: "string" },
  runs: { type: "string", default: "3" },
  "style-delay-ms": { type: "string", default: "0" },
  "landmark-delay-ms": { type: "string", default: "0" },
  "landmark-pattern": { type: "string", default: "/images/landmarks/" },
} });
const runs = Number(values.runs);
const styleDelay = Number(values["style-delay-ms"]);
const landmarkDelay = Number(values["landmark-delay-ms"]);
if (!values.baseline || !values.candidate || !Number.isInteger(runs) || runs < 1 || runs > 10 ||
    ![styleDelay, landmarkDelay].every((n) => Number.isFinite(n) && n >= 0 && n <= 8000)) {
  throw Error("Specify --baseline and --candidate; runs 1–10 and delays 0–8000 ms.");
}
const urls = Object.fromEntries(["baseline", "candidate"].map((key) => {
  const url = new URL(values[key]);
  url.searchParams.set("perf", "1");
  return [key, url.toString()];
}));
const proxy = process.env.MAP_BENCH_PROXY;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  ...(proxy ? { proxy: { server: proxy } } : {}),
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
const samples = { baseline: [], candidate: [] };
try {
  for (let index = 0; index < runs; index++) {
    // 片側だけが時間帯や共有リソースの偏りを受けにくいよう、順番を交互にする。
    for (const key of index % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"]) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
        ignoreHTTPSErrors: process.env.MAP_BENCH_IGNORE_PROXY_CERT === "1",
      });
      try {
        const page = await context.newPage();
        await context.addInitScript(() => {
          localStorage.setItem("nicchyo-map-intro-seen", "1");
          window.mapStartupProbe = {};
          const mark = (name) => { window.mapStartupProbe[name] ??= performance.now(); };
          const check = () => {
            const overlay = document.querySelector(".map-loading-overlay");
            if (overlay) mark("loadingShown");
            if (window.mapStartupProbe.loadingShown != null && !overlay) mark("loadingGone");
            if (document.querySelector(".maplibregl-canvas")) mark("canvas");
            const search = document.querySelector('input[placeholder="お店をさがす"]');
            if (search) {
              mark("searchDOM");
              const rect = search.getBoundingClientRect();
              if (document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === search) mark("searchHit");
            }
            if (window.mapStartupProbe.loadingGone == null && performance.now() < 55000) requestAnimationFrame(check);
          };
          requestAnimationFrame(check);
        });
        const u = new URL(urls[key]);
        // 接続だけを先に開き、地図ページや関連 JS は事前に開かない。
        await page.goto(new URL("/robots.txt", u).href, { waitUntil: "domcontentloaded", timeout: 45000 });
        const delayed = { style: 0, landmark: 0 };
        if (styleDelay || landmarkDelay) {
          await context.route("**/*", async (route) => {
            const r = new URL(route.request().url());
            const upstreamStyle = r.origin === "https://tiles.openfreemap.org" && ["/styles/positron", "/planet"].includes(r.pathname);
            const landmark = r.href.includes(values["landmark-pattern"]) && route.request().resourceType() === "image";
            if (upstreamStyle && styleDelay) {
              delayed.style += 1;
              await new Promise((resolve) => setTimeout(resolve, styleDelay));
            } else if (landmark && landmarkDelay) {
              delayed.landmark += 1;
              await new Promise((resolve) => setTimeout(resolve, landmarkDelay));
            }
            await route.continue().catch(() => {});
          });
        }
        const res = await page.goto(u.href, { waitUntil: "domcontentloaded", timeout: 45000 });
        await page.waitForFunction(() => window.mapStartupProbe?.loadingGone != null, null, { timeout: 45000 });
        // overlay のタイムアウトを、描画完了と取り違えない。
        await page.waitForFunction(() => {
          const map = window.__nicchyoMapLibre;
          if (!map?.isStyleLoaded() || !map.areTilesLoaded()) return false;
          window.mapStartupProbe.basemapReady ??= performance.now();
          return true;
        }, null, { timeout: 20000 });
        if (landmarkDelay) await page.waitForTimeout(landmarkDelay + 300);
        const metrics = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0];
          const ns = performance.getEntriesByType("resource");
          const bg = ns.filter(({ name }) => {
            const { hostname, pathname } = new URL(name);
            return (hostname === "tiles.openfreemap.org" && ["/styles/positron", "/planet"].includes(pathname)) ||
              pathname === "/api/map/basemap-style";
          });
          const timing = Object.fromEntries(performance.getEntriesByType("mark").filter(m => m.name.startsWith("nicchyo-map:")).map(m => [m.name, m.startTime - nav.responseStart]));
          return {
            ttfb: nav.responseStart, htmlMs: nav.responseEnd - nav.responseStart,
            searchMs: window.mapStartupProbe.searchHit - nav.responseStart,
            overlayMs: window.mapStartupProbe.loadingGone - nav.responseStart,
            mapMs: Math.max(window.mapStartupProbe.loadingGone, window.mapStartupProbe.basemapReady) - nav.responseStart,
            backgroundRequests: bg.length,
            configMs: bg.length ? Math.max(...bg.map(r => r.responseEnd)) - Math.min(...bg.map(r => r.startTime)) : null,
            ...timing,
          };
        });
        if (!res?.ok() || !Number.isFinite(metrics.searchMs) || !Number.isFinite(metrics.mapMs)) throw Error("Map readiness / search could not be verified.");
        const result = { index, ...metrics, delayed };
        samples[key].push(result);
        console.log(JSON.stringify({ key, ...result }));
      } catch (error) {
        console.log(JSON.stringify({ key, index, error: String(error) }));
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
for (const [key, results] of Object.entries(samples)) {
  const median = (field) => {
    const vals = results.map((r) => r[field]).filter(Number.isFinite).sort((a, b) => a - b);
    return vals.length ? Math.round((vals[Math.floor((vals.length - 1) / 2)] + vals[Math.floor(vals.length / 2)]) / 2) : null;
  };
  console.log(JSON.stringify({ key, runs: results.length, searchMs: median("searchMs"), mapMs: median("mapMs"), configMs: median("configMs") }));
}
if (Object.values(samples).some((r) => r.length !== runs)) process.exitCode = 1;
