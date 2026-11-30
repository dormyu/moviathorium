import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { Entry } from "../src/diary";

async function discover(page: Page) {
  await page.goto("./");
  await page.getByRole("button", { name: /Browse catalog/ }).click();
}

async function localTitle(page: Page, name: string) {
  await page.getByRole("searchbox").fill(name);
  await page
    .getByRole("button", { name: new RegExp("^" + name + " ") })
    .first()
    .click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
}

async function backup(page: Page): Promise<{ format: string; version: number; entries: Entry[] }> {
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await event;
  expect(file.suggestedFilename()).toMatch(/^moviathorium-.*\.json$/);
  return JSON.parse(await readFile((await file.path())!, "utf8"));
}

async function importFile(page: Page, data: unknown) {
  await page.locator('input[type="file"]').setInputFiles({
    name: "diary.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
}

test("offers three entry paths and stores ratings independently of watched marks", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator("main button")).toHaveCount(3);
  await expect(page.getByText("Opening your diary…", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /Browse catalog/ }).click();
  await localTitle(page, "The Martian");
  const watched = page.getByRole("checkbox", { name: "Watched" });
  await watched.check();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  for (const n of [1, 2, 3, 4, 5]) {
    const radio = page.getByRole("radio", { name: `${n} out of 5` });
    await radio.check();
    await expect(radio).toBeChecked();
  }
  await watched.uncheck();
  const saved = await backup(page);
  expect(saved.entries[0]).toMatchObject({ watched: false, rating: 5 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "My diary" })).toBeVisible();
  await page.getByRole("button", { name: /^The Martian / }).click();
  await expect(page.getByRole("radio", { name: "5 out of 5" })).toBeChecked();
  await page.getByRole("button", { name: "Clear rating" }).click();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("exports a movie and series and restores them in a fresh browser profile", async ({
  page,
  browser,
}) => {
  await discover(page);
  await localTitle(page, "The Martian");
  await page.getByRole("radio", { name: "5 out of 5" }).check();
  await page.getByRole("textbox", { name: "Personal note" }).fill("Watch the ending again.");
  await page.getByRole("button", { name: /Back to list/ }).click();
  await localTitle(page, "Breaking Bad");
  await page.getByRole("checkbox").check();
  const exported = await backup(page);
  expect(exported.entries).toHaveLength(2);
  expect(exported.entries.find((e) => e.kind === "series")).toMatchObject({
    watched: true,
    rating: null,
  });
  const fresh = await browser.newContext();
  try {
    const returned = await fresh.newPage();
    await returned.goto(page.url());
    await expect(returned.getByRole("button", { name: /Import diary/ })).toBeVisible();
    await importFile(returned, exported);
    await expect(returned.getByText("Imported 2 entries.")).toBeVisible();
    await expect(returned.getByRole("button", { name: /^Breaking Bad .*Watched/ })).toBeVisible();
    await returned.getByRole("button", { name: /^The Martian / }).click();
    await expect(returned.getByRole("textbox", { name: "Personal note" })).toHaveValue(
      "Watch the ending again.",
    );
    expect(await backup(returned)).toEqual(exported);
  } finally {
    await fresh.close();
  }
});

test("finishes all ten quiz films and builds recommendations only from star answers", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: /Start quick quiz/ }).click();
  await page.getByRole("radio", { name: "5 out of 5" }).click();
  for (let i = 2; i <= 10; i++) {
    await expect(page.getByText(`Film ${i} of 10`, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Haven't seen it" }).click();
  }
  await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();
  await expect(page.getByText("Based on 1 star rating.")).toBeVisible();
  const titlesBefore = await page.locator(".title-row strong").allTextContents();
  expect(titlesBefore.length).toBeGreaterThan(0);
  await page.locator(".title-row").first().click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Back to list/ }).click();
  await expect(page.getByText("Based on 1 star rating.")).toBeVisible();
  expect(await page.locator(".title-row strong").allTextContents()).toEqual(titlesBefore);
});

test("rejects unsupported files and asks before replacing a matching entry", async ({ page }) => {
  await discover(page);
  await localTitle(page, "The Martian");
  await page.getByRole("radio", { name: "2 out of 5" }).check();
  const saved = await backup(page);
  await importFile(page, { ...saved, version: 9 });
  await expect(page.getByRole("alert")).toContainText("not supported");
  await importFile(page, {
    ...saved,
    entries: [saved.entries[0], { ...saved.entries[0], rating: 8 }],
  });
  await expect(page.getByRole("alert")).toContainText("invalid");
  const changed = { ...saved, entries: [{ ...saved.entries[0], rating: 4 }] };
  await importFile(page, changed);
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(await backup(page)).toEqual(saved);
  await importFile(page, changed);
  await page.getByRole("button", { name: "Merge backup" }).click();
  await expect(page.getByText("Imported 1 entry.")).toBeVisible();
  expect(await backup(page)).toEqual(changed);
});

test("keeps an exportable session when device storage is blocked", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", {
      get() {
        throw new DOMException("Storage disabled", "SecurityError");
      },
    }),
  );
  await discover(page);
  await expect(page.getByRole("status")).toContainText("Device storage is unavailable");
  await localTitle(page, "The Martian");
  await page.getByRole("radio", { name: "4 out of 5" }).check();
  expect((await backup(page)).entries[0].rating).toBe(4);
  await page.reload();
  await expect(page.getByRole("button", { name: /Import diary/ })).toBeVisible();
});

test("migrates a legacy rating and merges independent edits from two tabs", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("moviathorium:rating:the-martian-2015", "4");
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.goto("./");
  await page.getByRole("button", { name: /^The Martian / }).click();
  await expect(page.getByRole("radio", { name: "4 out of 5" })).toBeChecked();
  const second = await context.newPage();
  await second.goto(page.url());
  await second.getByRole("button", { name: /^The Martian / }).click();
  await Promise.all([
    page.getByRole("checkbox").check(),
    second.getByRole("textbox", { name: "Personal note" }).fill("From the other tab"),
  ]);
  await expect(second.getByRole("checkbox")).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Personal note" })).toHaveValue(
    "From the other tab",
  );
  expect((await backup(page)).entries[0]).toMatchObject({
    watched: true,
    rating: 4,
    note: "From the other tab",
  });
});
