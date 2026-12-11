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
  await expect(page.getByRole("heading", { level: 1, name: "Your places" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(4);
  const more = page.getByRole("button", { name: /^Rename or delete / }).first();

  // Rename: dialog, focus in the field, saved across a reload.
  await more.click();
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Rename project" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill("Santos residence");
  await dialog.getByRole("button", { name: "Save name" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("link", { name: "Open Santos residence" })).toBeVisible();

  // Delete: Escape and "Keep it" both cancel; "Delete project" removes it.
  const askDelete = async () => {
    await more.click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
  };
  const del = page.getByRole("dialog", { name: "Delete this project?" });
  await askDelete();
  await expect(del.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(del).toBeHidden();
  await askDelete();
  await del.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(4);
  await askDelete();
  await del.getByRole("button", { name: "Delete project" }).click();
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(3);
});

test("new plan: add an example, import a plan file, reject a bad file", async ({ page }) => {
  await page.goto("/new");
  await page.getByRole("button", { name: "Example", exact: true }).click();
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

test("snap (demo mode): nothing typed, one tap on a door, ready and labelled as demo", async ({ page }) => {
  await page.goto("/new");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.setInputFiles("#image-input", "public/icons/icon-512.png");
  await expect(page).toHaveURL(/\/new\/job\//);
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.waitForURL(/\/projects\/[^/]+\/size$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "How wide is this door?" })).toBeVisible();

  // No width is preselected, so nothing can be saved as measured by accident.
  await expect(page.getByRole("group", { name: "Door width" }).locator('[aria-pressed="true"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Build my place" }).click();
  await expect(page.getByRole("alert")).toContainText("door's width");
  await expect(page).toHaveURL(/\/size$/);

  // A wider chip means a bigger place; a typed width works too.
  const about = page.getByRole("status").filter({ hasText: "comes out about" });
  await page.getByRole("button", { name: "80 cm" }).click();
  const at80 = await about.textContent();
  await page.getByRole("button", { name: "90 cm" }).click();
  await expect(about).not.toHaveText(at80!);
  const at90 = await about.textContent();
  await page.getByRole("button", { name: "Type another width" }).click();
  await page.getByRole("textbox", { name: "Door width" }).fill("90");
  await expect(about).toHaveText(at90!);

  await page.getByRole("button", { name: "Build my place" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Home 1 is ready!" })).toBeVisible();
  await expect(page.getByText("Demo result.")).toBeVisible();
});

/** Demo upload up to the size step. The sample is the two-bedroom plan: 6.1 x 7.9 m as drawn. */
async function snapToSize(page: Page) {
  await page.goto("/new");
  await page.setInputFiles("#image-input", "public/icons/icon-512.png");
  await page.waitForURL(/\/projects\/[^/]+\/size$/, { timeout: 30_000 });
}

/** What was stored, read back after a reload. */
async function expectSaved(page: Page, size: string, estimated = false) {
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await page.reload();
  await expect(page.getByText(`· ${size}`)).toBeVisible();
  await expect(page.getByText("(estimated)")).toHaveCount(estimated ? 1 : 0);
}

for (const [door, size] of [
  [null, "6.0 × 7.7 m"], // the preselected bathroom door
  ["Door 1", "4.0 × 5.2 m"], // the wider entrance gap
] as const) {
  test(`size from ${door ?? "the preselected door"} at 90 cm saves ${size}`, async ({ page }) => {
    await snapToSize(page);
    if (door) await page.getByRole("button", { name: door, exact: true }).click();
    await page.getByRole("button", { name: "90 cm" }).click();
    await page.getByRole("button", { name: "Build my place" }).click();
    await expectSaved(page, size);
  });
}

/** Wall tap targets that coincide with a grey (gap-filling) wall; and the counts. */
async function greyWalls(page: Page) {
  return page.locator("figure svg").evaluate((svg) => {
    const key = (l: Element) => ["x1", "y1", "x2", "y2"].map((a) => l.getAttribute(a)).join(",");
    const all = (part: string) => [...svg.querySelectorAll(`line[class*="${part}"]`)];
    const grey = new Set(all("wallFill").map(key));
    const hits = all("wallHit");
    return { grey: grey.size, hits: hits.length, tappableGrey: hits.filter((l) => grey.has(key(l))).length };
  });
}

test("grey gap walls cannot be a size reference, on the size or the edit screen", async ({ page }) => {
  await snapToSize(page);
  await page.getByRole("button", { name: "Use a wall instead" }).click();
  const check = async () => {
    const walls = await greyWalls(page);
    expect(walls.grey).toBeGreaterThan(0);
    expect(walls.tappableGrey).toBe(0);
    // The list offers exactly the tappable walls, plus its placeholder.
    await expect(page.getByLabel("Wall", { exact: true }).locator("option")).toHaveCount(walls.hits + 1);
  };
  await check();

  // A real click in the middle of each grey wall never picks that grey wall.
  const select = page.getByLabel("Wall", { exact: true });
  const offered = await select.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  for (const grey of await page.locator('figure svg line[class*="wallFill"]').all()) {
    const box = (await grey.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    expect(offered).toContain(await select.inputValue());
  }

  await page.goto(page.url().replace(/\/size$/, "/edit"));
  await page.getByRole("button", { name: "One wall" }).click();
  await check();
});

test("skip keeps the size as it was", async ({ page }) => {
  await snapToSize(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expectSaved(page, "6.1 × 7.9 m");

  // A plan with no stated scale stays marked as estimated.
  await openProject(page, "Bungalow");
  await page.getByRole("link", { name: "Set the real size" }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expectSaved(page, "12.0 × 8.0 m", true);
});

test("size without a door: estimated until one wall is measured", async ({ page }) => {
  await openProject(page, "Bungalow");
  await expect(page.getByText("(estimated)")).toBeVisible();
  await page.getByRole("link", { name: "Set the real size" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "How long is one wall?" })).toBeVisible();
  await page.getByRole("button", { name: "Build my place" }).click();
  await expect(page.getByRole("alert")).toContainText("Tap a wall");
  await page.getByLabel("Wall", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Its real length").fill("20");
  await page.getByRole("button", { name: "Build my place" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bungalow is ready!" })).toBeVisible();
  await expect(page.getByText("(estimated)")).toHaveCount(0);
  await expectSaved(page, "20.0 × 13.3 m");
});

test("edit plan: rooms toggle, set real size, one-wall mode, downloads", async ({ page }) => {
  await openProject(page);
  await page.getByRole("link", { name: "Edit plan" }).click();
  const rooms = page.getByRole("checkbox", { name: "Rooms" });
  await rooms.uncheck();
  await expect(rooms).not.toBeChecked();
  await rooms.check();

  await page.getByLabel("Longest side of the building").fill("10");
  await page.getByRole("button", { name: "Save size" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(page.getByText(/× 10(\.0)? m/).first()).toBeVisible();
  await expect(page.getByText("estimated, not yet measured")).toHaveCount(0);

  await page.getByRole("button", { name: "One wall" }).click();
  await expect(page.getByRole("button", { name: "One wall" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Wall", { exact: true }).selectOption({ index: 1 });
  await expect(page.getByLabel("Real length of that wall")).toBeVisible();

  const json = page.waitForEvent("download");
  await page.getByRole("button", { name: "Plan file (.json)" }).click();
  expect((await json).suggestedFilename()).toMatch(/\.json$/);
  const glb = page.waitForEvent("download");
  await page.getByRole("button", { name: "3D model (.glb)" }).click();
  expect((await glb).suggestedFilename()).toMatch(/\.glb$/);
});

test("3D viewer: renders, switches view, toggles, exports GLB", async ({ page }) => {
  test.setTimeout(180_000); // software WebGL in headless Chrome is slow
  const id = await openProject(page);
  await page.getByRole("link", { name: "See it in 3D" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${id}/3d$`));
  await expect(page.getByRole("heading", { level: 1, name: "Two-bedroom flat" })).toBeVisible();
  await expect(page.locator("canvas").first()).toBeVisible();
  await page.getByRole("button", { name: "Top view" }).click();
  await expect(page.getByRole("button", { name: "Top view" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "See-through walls" }).click();
  await expect(page.getByRole("button", { name: "See-through walls" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Reset view" }).click();
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("checkbox", { name: "Room names" }).uncheck();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save 3D file (.glb)" }).click();
  expect((await dl).suggestedFilename()).toMatch(/\.glb$/);
});

test("phone: three-item bar, More holds the rest, targets are at least 44 px", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "the wide layout keeps a full side rail");
  const nav = page.getByRole("navigation", { name: "Main" });
  const tooSmall = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('a, button, select, [role="button"]')]
        .filter((el) => !(el.matches("a") && el.closest("p, h1, h2")))
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 1 && r.height > 1 && (r.width < 44 || r.height < 44))
        .map(({ el, r }) => `${el.textContent || el.getAttribute("aria-label")} ${r.width}x${r.height}`),
    );

  await page.goto("/");
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(4);
  await expect(nav.getByRole("link")).toHaveText(["Home", "New plan", "More"]);
  expect(await tooSmall()).toEqual([]);
  await nav.getByRole("link", { name: "More" }).click();
  for (const name of ["Live map", "Settings", "How it works"]) {
    await expect(page.getByRole("main").getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  expect(await tooSmall()).toEqual([]);

  // The journey has its own back button and no bar.
  await openProject(page);
  await expect(nav).toBeHidden();
  expect(await tooSmall()).toEqual([]);
  for (const path of ["size", "edit"]) {
    await page.goto(`${page.url().replace(/\/(size|edit)$/, "")}/${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await tooSmall()).toEqual([]);
  }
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
    await expect(page.getByRole("heading", { level: 1, name: "Your places" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(4);
    await page.getByRole("link", { name: "Open Bungalow" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Bungalow" })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});
