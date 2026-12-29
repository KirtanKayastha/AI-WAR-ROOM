import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 20000 },
  use: {
    channel: process.env.CHROME_CHANNEL || "chrome",
    baseURL: "http://127.0.0.1:3000",
    viewport: { width: 1440, height: 960 },
    screenshot: "only-on-failure",
  },
});
