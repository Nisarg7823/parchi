import { defineConfig } from "@playwright/test";

// Browser tests: a clinic copy on :3101 (sign-in and database are stand-ins on this machine) and a demo copy with no settings at all on :3102.
// Locally they use the Chrome that is already installed; in CI the workflow installs Chromium.
export default defineConfig({
  testDir: "tests/browser",
  timeout: 90_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  outputDir: "tests/browser/.results",
  use: { baseURL: "http://localhost:3101", ...(process.env.CI ? {} : { channel: "chrome" }), screenshot: "off", trace: "off" },
  projects: [
    { name: "chromium", use: { viewport: { width: 1360, height: 850 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
  ],
  webServer: { command: "node tests/browser/stack.mjs", url: "http://localhost:3101/api/health", reuseExistingServer: false, timeout: 240_000, stdout: "pipe" },
});
