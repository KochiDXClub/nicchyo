import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

const baseURL = "http://127.0.0.1:3114";
const fixtureURL = "http://127.0.0.1:3115";
export default defineConfig({
  ...base,
  testMatch: "shop-search.journey.ts",
  use: { ...base.use, baseURL, launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  webServer: [
    { command: "node tests/e2e/fixtures/public-shops.mjs", url: fixtureURL },
    {
      command: "npm run dev -- --hostname 127.0.0.1 --port 3114",
      url: baseURL + "/robots.txt",
      env: {
        NEXT_PUBLIC_SUPABASE_URL: fixtureURL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: "fixture-public-key",
        SUPABASE_SERVICE_ROLE_KEY: "fixture-server-key",
      },
      timeout: 120000,
    },
  ],
});
