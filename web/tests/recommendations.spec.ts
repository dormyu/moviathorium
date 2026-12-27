import { expect, test } from "@playwright/test";

test("re-ranks the example without saving it and switches benchmark cohorts", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("link", { name: "Model lab" }).click();
  await expect(page).toHaveURL(/#lab$/);
  const first = page.locator(".ranking").first();
  await expect(first).toContainText("Interstellar");
  await page.getByRole("radiogroup", { name: "The Martian" }).getByLabel("1 out of 5").check();
  await expect(first).not.toContainText("Interstellar");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(first).toContainText("Interstellar");
  await page.locator(".ranking").nth(1).click();
  await expect(page.locator(".breakdown")).toContainText("Arrival");
  await page.getByRole("button", { name: "Quiz simulation" }).click();
  await expect(page.getByText(/6,762 viewers new to this film pool/)).toBeVisible();
  await page.getByRole("link", { name: /Back to the diary/ }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /Start quick quiz/ })).toBeVisible();
});

test("shares a theme snapshot and compares it against a different diary", async ({ page, browser }) => {
  await page.goto("./");
  await page.getByRole("button", { name: /Browse catalog/ }).click();
  await page.getByRole("button", { name: /^The Martian / }).click();
  await page.getByRole("radio", { name: "5 out of 5" }).check();
  await page.getByRole("textbox", { name: "Personal note" }).fill("Only on this device");
  await page.getByRole("button", { name: "Compare tastes" }).click();
  await expect(page.getByRole("img", { name: /Scan to compare/ })).toBeVisible();
  const url = await page.getByLabel("Taste profile link").inputValue();
  expect(url).toMatch(/\/moviathorium\/#p=[\w-]{88}$/);
  const friend = await browser.newContext();
  try {
    const visitor = await friend.newPage();
    const requests: string[] = [];
    visitor.on("request", (request) => requests.push(request.url()));
    await visitor.goto(url);
    await expect(visitor.getByText(/Too little shared taste data/)).toBeVisible();
    await visitor.getByRole("button", { name: /Browse catalog/ }).click();
    await visitor.getByRole("button", { name: /^The Martian / }).click();
    await expect(visitor.getByLabel("Personal note")).toHaveValue("");
    await visitor.getByRole("radio", { name: "5 out of 5" }).check();
    await expect(visitor.getByRole("heading", { name: "100.0% taste match" })).toBeVisible();
    expect(requests.some((request) => request.includes(url.split("#")[1]))).toBe(false);
    await visitor.goto(new URL("#p=bad", url).href);
    await expect(visitor.getByText(/profile link is invalid/)).toBeVisible();
    await visitor.getByRole("link", { name: "Dismiss" }).click();
    await expect(visitor.getByLabel("Taste comparison")).toHaveCount(0);
  } finally {
    await friend.close();
  }
});

test("recovers from an unavailable model while retaining theme suggestions", async ({ page }) => {
  await page.route("**/assets/model-*.json", (route) => route.abort(), { times: 1 });
  await page.goto("./");
  await page.getByRole("button", { name: /Start quick quiz/ }).click();
  await page.getByRole("radio", { name: "5 out of 5" }).click();
  await expect(page.getByText("Film 2 of 10")).toBeVisible();
  await page.getByRole("button", { name: "Finish early" }).click();
  await expect(page.getByText(/Showing theme matches/)).toBeVisible();
  await expect(page.locator(".title-row").first()).toContainText("Matches");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".title-row").first()).toContainText("Because you liked The Martian");
});
