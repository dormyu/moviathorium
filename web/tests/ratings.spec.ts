import { expect, test } from "@playwright/test";

test("restores each star rating after a reload", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("radio")).toHaveCount(6);
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);

  for (const stars of [1, 2, 3, 4, 5]) {
    const choice = page.getByRole("radio", { name: `${stars} out of 5` });
    await choice.check();
    await page.reload();
    await expect(choice).toBeChecked();
  }
});

test("keeps the unwatched flag on the next visit and lets it be replaced", async ({ context, page }) => {
  await page.goto("./");
  await page.getByRole("radio", { name: "Haven't seen it" }).check();
  await page.close();

  const nextVisit = await context.newPage();
  await nextVisit.goto("./");
  await expect(nextVisit.getByRole("radio", { name: "Haven't seen it" })).toBeChecked();
  await nextVisit.getByRole("radio", { name: "3 out of 5" }).check();
  await nextVisit.reload();
  await expect(nextVisit.getByRole("radio", { name: "3 out of 5" })).toBeChecked();
  await expect(nextVisit.getByRole("radio", { name: "Haven't seen it" })).not.toBeChecked();
});

test("updates other tabs when a rating changes or site data is cleared", async ({ context, page }) => {
  await page.goto("./");
  const secondTab = await context.newPage();
  await secondTab.goto("./");

  await page.getByRole("radio", { name: "5 out of 5" }).check();
  await expect(secondTab.getByRole("radio", { name: "5 out of 5" })).toBeChecked();
  await page.evaluate(() => localStorage.clear());
  await expect(secondTab.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("a fresh browser profile starts with an empty diary", async ({ browser, page }) => {
  await page.goto("./");
  await page.getByRole("radio", { name: "2 out of 5" }).check();

  const otherProfile = await browser.newContext();
  try {
    const otherPage = await otherProfile.newPage();
    await otherPage.goto(page.url());
    await expect(otherPage.getByRole("radio", { name: "2 out of 5" })).not.toBeChecked();
    await expect(page.getByRole("radio", { name: "2 out of 5" })).toBeChecked();
  } finally {
    await otherProfile.close();
  }
});

test("explains a failed save when browser storage is blocked", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage disabled", "SecurityError"); },
    });
  });
  await page.goto("./");
  await expect(page.getByRole("status")).toContainText("Browser storage is unavailable");
  const choice = page.getByRole("radio", { name: "4 out of 5" });
  await choice.check();
  await expect(choice).toBeChecked();
  await expect(page.getByRole("status")).toContainText("Could not save your choice");
  await page.reload();
  await expect(choice).not.toBeChecked();
});
