/**
 * Every user-facing flow except the AI pipeline, against the built app with
 * demo mode on. Each test starts from a fresh browser context (empty
 * IndexedDB), so the library seeds the bundled examples on first visit.
 */
import { test as base, expect, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

const SAMPLE_JSON = fileURLToPath(new URL("../public/samples/bungalow.json", import.meta.url));
const HUB = process.env.E2E_HUB ?? "ws://127.0.0.1:8765";

/** Demo mode on, install banner off; fail on any uncaught error or console error. */
const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page, context }, use) => {
      await context.addInitScript(() => {
        if (!localStorage.getItem("planliftar.settings")) {
          localStorage.setItem("planliftar.settings", JSON.stringify({ state: { demoMode: true, installDismissed: true }, version: 1 }));
        }
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => {
        const t = m.text();
        if (m.type() === "error" && !/WebSocket connection to .* failed|WebGL|GPU stall/i.test(t)) errors.push(t);
      });
      await use(errors);
      expect(errors, "page and console errors").toEqual([]);
    },
    { auto: true },
  ],
});

async function openProject(page: Page, name = "Two-bedroom flat"): Promise<string> {
  await page.goto("/");
  await page.getByRole("link", { name: `Open ${name}` }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return page.url().split("/projects/")[1];
}

test("library: seeds examples, rename persists, delete asks first", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(4);

  // Rename: dialog, focus in the field, saved across a reload.
  await page.getByRole("button", { name: "Rename" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Rename project" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill("Santos residence");
  await dialog.getByRole("button", { name: "Save name" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("link", { name: "Open Santos residence" })).toBeVisible();

  // Delete: Escape and "Keep it" both cancel; "Delete project" removes it.
  await page.getByRole("button", { name: "Delete" }).first().click();
  const del = page.getByRole("dialog", { name: "Delete this project?" });
  await expect(del.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(del).toBeHidden();
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(4);
  await page.getByRole("button", { name: "Delete" }).first().click();
  await del.getByRole("button", { name: "Delete project" }).click();
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(3);
});

test("new project: add an example, import a plan file, reject a bad file", async ({ page }) => {
  await page.goto("/new");
  await page.getByRole("button", { name: "Add example: Bungalow" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Bungalow" })).toBeVisible();

  await page.goto("/new");
  await page.setInputFiles("#json-input", SAMPLE_JSON);
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "bungalow" })).toBeVisible();

  await page.goto("/new");
  await page.setInputFiles("#json-input", { name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{not json") });
  await expect(page.getByRole("alert")).toContainText("broken.json");
  await expect(page.getByRole("alert")).toContainText("not valid JSON");
});

test("upload (demo mode): progress, then a saved result labelled as demo", async ({ page }) => {
  await page.goto("/new");
  await expect(page.getByRole("button", { name: "Analyse plan" })).toBeDisabled();
  await page.setInputFiles("#image-input", "public/icons/icon-512.png");
  await page.getByLabel("Project name").fill("Demo upload");
  await page.getByRole("button", { name: "Analyse plan" }).click();
  await expect(page).toHaveURL(/\/new\/job\//);
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.waitForURL(/\/projects\/[^/]+$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Demo upload" })).toBeVisible();
  await expect(page.getByText("Demo result.")).toBeVisible();
});

test("plan: rooms toggle, set real size, one-wall mode, downloads", async ({ page }) => {
  await openProject(page);
  const rooms = page.getByRole("checkbox", { name: "Rooms" });
  await rooms.uncheck();
  await expect(rooms).not.toBeChecked();
  await rooms.check();

  await page.getByLabel("Longest side of the building").fill("10");
  await page.getByRole("button", { name: "Save size" }).click();
  await expect(page.getByRole("status").filter({ hasText: /./ }).first()).toBeVisible();
  await expect(page.getByText(/× 10(\.0)? m/).first()).toBeVisible();
  await expect(page.getByText("estimated, not yet measured")).toHaveCount(0);

  await page.getByRole("button", { name: "One wall" }).click();
  await expect(page.getByRole("button", { name: "One wall" })).toHaveAttribute("aria-pressed", "true");
  const select = page.getByLabel("Wall", { exact: true });
  await select.selectOption({ index: 1 });
  await expect(page.getByLabel("Real length of that wall")).toBeVisible();

  const json = page.waitForEvent("download");
  await page.getByRole("button", { name: "Plan file (.json)" }).click();
  expect((await json).suggestedFilename()).toMatch(/\.json$/);
  const glb = page.waitForEvent("download");
  await page.getByRole("button", { name: "3D model (.glb)" }).click();
  expect((await glb).suggestedFilename()).toMatch(/\.glb$/);
});

test("3D viewer: titled, renders, toggles, exports GLB", async ({ page }) => {
  test.setTimeout(180_000); // software WebGL in headless Chrome is slow
  const id = await openProject(page);
  await page.getByRole("link", { name: "View in 3D" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${id}/3d$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("3D view");
  await expect(page.locator("canvas").first()).toBeVisible();
  await page.getByRole("checkbox", { name: "See-through walls" }).check();
  await page.getByRole("checkbox", { name: "Room names" }).uncheck();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export GLB" }).click();
  expect((await dl).suggestedFilename()).toMatch(/\.glb$/);
});

test("AR without WebXR: fallback explains itself and still offers the model", async ({ page }, info) => {
  const id = await openProject(page);
  await page.goto(`/projects/${id}/ar`);
  const heading = info.project.name === "phone" ? "View it in your room" : "AR needs a phone";
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("model-viewer")).toBeVisible({ timeout: 20_000 });
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: /Download/ }).first().click();
  expect((await dl).suggestedFilename()).toMatch(/\.glb$/);
});

test("live map: waiting state, then the demo walk moves the dot", async ({ page }) => {
  const id = await openProject(page);
  await page.goto(`/projects/${id}/map`);
  await expect(page.getByRole("heading", { name: "Waiting for a phone" })).toBeVisible();
  await page.getByRole("button", { name: "Play a demo walk" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for a phone" })).toBeHidden();
  await expect(page.getByRole("status").first()).toContainText(/demo/i);
});

test("live map across two browsers through the hub: phone test walk drives the laptop map", async ({ browser, page }, info) => {
  test.skip(info.project.name !== "desktop", "two-context test; the viewer is the laptop");
  test.setTimeout(120_000);
  const settings = JSON.stringify({ state: { demoMode: true, installDismissed: true, hubMode: "custom", hubUrl: HUB }, version: 1 });
  await page.evaluate((s) => localStorage.setItem("planliftar.settings", s), settings).catch(() => {});
  await page.goto("/");
  await page.evaluate((s) => localStorage.setItem("planliftar.settings", s), settings);
  // ?shared=1 waits for a plan from the hub instead of falling back to the
  // library (the standalone hub forwards plans live but does not replay them).
  await page.goto("/map?shared=1");

  const phoneCtx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  await phoneCtx.addInitScript((s) => localStorage.setItem("planliftar.settings", s), settings);
  const phone = await phoneCtx.newPage();
  try {
    const pid = await openProject(phone, "Bungalow");
    await phone.goto(`/projects/${pid}/ar?fake=1`);
    await expect(phone.getByText(/\(([1-9]\d*) sent\)/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("shared-plan")).toContainText("Bungalow", { timeout: 15_000 });
    await expect(page.getByRole("status").filter({ hasText: "Phone live" })).toBeVisible({ timeout: 10_000 });
  } finally {
    await phoneCtx.close();
  }
});

test("settings: units persist, clear all data, add examples back", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Feet" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Feet" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/");
  await expect(page.getByText(/\d ft/).first()).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: "Clear all data" }).click();
  const dlg = page.getByRole("dialog", { name: "Clear all data?" });
  await expect(dlg.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dlg.getByRole("button", { name: "Clear everything" }).click();
  await expect(page.getByRole("status").filter({ hasText: "All data cleared." })).toBeVisible();
  await page.getByRole("button", { name: "Add the example plans" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Added \d+ example plans/ })).toBeVisible();
});

test("not found, keyboard skip link and visible focus", async ({ page }, info) => {
  await page.goto("/nope");
  await expect(page.getByRole("heading", { level: 1, name: "There is no page at this address" })).toBeVisible();
  test.skip(info.project.name === "phone", "keyboard path checked on desktop");
  await page.goto("/");
  await page.keyboard.press("Tab");
  const focused = page.locator(":focus");
  await expect(focused).toContainText(/skip/i);
  const outline = await focused.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("offline: the shell and library reload without a network", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(4);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(4);
    await page.getByRole("link", { name: "Open Bungalow" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Bungalow" })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});
