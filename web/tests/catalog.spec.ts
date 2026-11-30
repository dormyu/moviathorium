import { expect, test } from "@playwright/test";

test("looks up external metadata without sending diary entries to the catalog", async ({
  page,
}) => {
  const id = "Q999999991";
  const label = (value: string) => ({ en: { value } });
  const claim = (value: object) => ({ rank: "normal", mainsnak: { datavalue: { value } } });
  const requests: URL[] = [];
  await page.route("https://www.wikidata.org/w/api.php?**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push(url);
    expect(request.method()).toBe("GET");
    expect(request.postData()).toBeNull();
    const response =
      url.searchParams.get("list") === "search"
        ? { query: { search: [{ title: id }] } }
        : url.searchParams.get("props") === "labels|descriptions|aliases"
          ? {
              entities: {
                [id]: {
                  labels: label("External series"),
                  descriptions: label("A television series"),
                },
              },
            }
          : url.searchParams.get("props") === "labels|claims"
            ? {
                entities: {
                  [id]: {
                    labels: label("External series"),
                    claims: {
                      P31: [claim({ id: "Q5398426" })],
                      P136: [claim({ id: "Q471839" })],
                      P580: [claim({ time: "+2022-01-01T00:00:00Z" })],
                    },
                  },
                },
              }
            : { entities: { Q471839: { labels: label("science fiction film") } } };
    await route.fulfill({ json: response });
  });
  await page.goto("./");
  await page.getByRole("button", { name: /Browse catalog/ }).click();
  await expect(page.getByRole("heading", { name: "Discover" })).toBeVisible();
  expect(requests.length).toBe(0);
  await page.getByRole("searchbox").fill("External series");
  await page.getByRole("button", { name: "Search Wikidata" }).click();
  await page.getByRole("button", { name: /External series A television series/ }).click();
  await expect(page.getByRole("heading", { name: "External series" })).toBeVisible();
  await expect(page.locator(".panel").getByText("Series · 2022", { exact: true })).toBeVisible();
  await expect(page.getByText("Science fiction", { exact: true })).toBeVisible();
  const lookups = requests.length;
  await page.getByRole("radio", { name: "5 out of 5" }).check();
  await page.getByRole("textbox", { name: "Personal note" }).fill("Private note");
  await page.getByRole("button", { name: "For you" }).click();
  await expect(page.getByText("Based on 1 star rating.")).toBeVisible();
  expect(requests.length).toBe(lookups);
});

test("keeps local search usable during a catalog outage", async ({ page }) => {
  await page.route("https://www.wikidata.org/w/api.php?**", (route) =>
    route.fulfill({ status: 429 }),
  );
  await page.goto("./");
  await page.getByRole("button", { name: /Browse catalog/ }).click();
  await page.getByRole("searchbox").fill("The Martian");
  await page.getByRole("button", { name: "Search Wikidata" }).click();
  await expect(page.getByRole("status")).toContainText("Wikidata is unavailable");
  await page.getByRole("button", { name: /^The Martian / }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "My diary" }).click();
  await expect(page.getByRole("button", { name: /^The Martian .*Watched/ })).toBeVisible();
});
