/**
 * UI end-to-end tests that need NO analysis server and no GPU: every screen
 * and flow except the AI pipeline itself. Uploads run through demo mode.
 *
 *   pnpm build && pnpm preview --port 4173 --strictPort   # in another shell
 *   python ../deliverables/livemap/server.py              # optional: live-map hub on :8765
 *   pnpm e2e:ui
 *
 * Uses the Chrome installed on the machine (CHROME_PATH to override), so no
 * browser download. Each spec runs as a phone and as a desktop.
 */
import { defineConfig, devices } from "@playwright/test";

// The Chrome already installed on this machine; CI installs Playwright's own
// chromium and leaves CHROME_PATH unset, so there is no executablePath there.
const executablePath =
  process.env.CHROME_PATH ??
  (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined);

export default defineConfig({
  testDir: "./e2e-ui",
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "e2e-results/ui-artifacts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:4173",
    headless: true,
    trace: "retain-on-failure",
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    },
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], browserName: "chromium" } },
    { name: "desktop", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
  ],
});
