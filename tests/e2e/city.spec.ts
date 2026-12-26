// Walks through the site as a visitor would, on a server with no AI key and no database.
import { ask, copied, expect, expectCity, openCity, panel, searchBox, test } from "./browser.ts";

test("the start page shows a city, and a link opens a project's own", async ({ page }) => {
  await page.goto("/");
  await expectCity(page);
  await page.getByRole("button", { name: "Build the city" }).click();
  await expect(page.locator("#start-error")).toHaveText("Paste a GitHub link first, or pick a folder.");
  await page.getByLabel("GitHub link").fill("https://github.com/corner/shop");
  await page.getByRole("button", { name: "Build the city" }).click();
  await expect(page).toHaveURL("/corner/shop");
  await expectCity(page);
  await expect(page.getByRole("region", { name: "How to read the city" })).toContainText("JavaScript");
});

test("the first tour walks past its stops, with the mouse and with the arrow keys", async ({ page }) => {
  await openCity(page);
  await page.getByRole("button", { name: "Take a first tour" }).click();
  await page.getByRole("button", { name: "Start the tour" }).click();
  const tour = page.getByRole("region", { name: "Guided tour" });
  await expect(tour).toContainText("Stop 1 of");
  await tour.getByRole("button", { name: "Next stop" }).click();
  await expect(tour).toContainText("Stop 2 of");
  await page.keyboard.press("ArrowRight");
  await expect(tour).toContainText("Stop 3 of");
  await page.keyboard.press("ArrowLeft");
  await expect(tour).toContainText("Stop 2 of");
  while (await tour.getByRole("button", { name: "Next stop" }).isVisible()) await tour.getByRole("button", { name: "Next stop" }).click();
  await tour.getByRole("button", { name: "Finish" }).click();
  await expect(tour).toBeHidden();
});

test("without AI, a question is answered from the map, with a diagram", async ({ page }) => {
  await openCity(page);
  await ask(page, "Where is the cart?");
  await expect(panel(page, "Where is the cart?")).toContainText("cart.js");
  await expect(panel(page, "Where is the cart?").locator("figure svg")).toBeVisible();
  await ask(page, "How does the zorblax quaffle?");
  await expect(panel(page, "How does the zorblax quaffle?")).toContainText("No file or function name matches your question.");
});

test("a tour link carries the whole tour when the server saves nothing", async ({ page }) => {
  await openCity(page);
  await ask(page, "Where is the cart?");
  await page.getByRole("button", { name: "Copy tour link" }).click();
  await expect.poll(() => copied(page)).toContain("#tour=");
  const link = await copied(page);
  await page.goto("about:blank"); // as a new visitor, not as a jump inside the open page
  await page.goto(link!);
  await expect(panel(page, "Where is the cart?")).toContainText("Someone shared this tour with you.");
});

test("a file opens from search, shows its code, and Back closes it", async ({ page }) => {
  await openCity(page);
  await searchBox(page).fill("pay.js");
  await page.getByRole("option", { name: /pay\.js.*src\/checkout/ }).click();
  await expect(page).toHaveURL(/file=src\/checkout\/pay\.js/);
  const file = panel(page, "pay.js");
  await file.getByRole("button", { name: "Show code" }).click();
  const code = page.getByRole("dialog", { name: "Code of src/checkout/pay.js" });
  await expect(code).toContainText("new Stripe().charge(card);");
  await page.keyboard.press("Escape");
  await expect(code).toBeHidden();
  await expect(file.getByRole("button", { name: "Show code" })).toBeFocused();
  await page.goBack();
  await expect(file).toBeHidden();
  await expect(page).toHaveURL("/corner/shop");
});

test("a picture in the repo shows its preview, straight from GitHub", async ({ page }) => {
  await openCity(page, "/corner/shop?file=images/logo.png");
  const preview = page.getByRole("img", { name: "Preview of logo.png" });
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
});

test("a link to a file that isn't on the map says so", async ({ page }) => {
  await openCity(page, "/corner/shop?file=src/old.js");
  await expect(page.getByRole("status")).toContainText("That file isn't in this city: src/old.js.");
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("That file isn't in this city")).toBeHidden();
});

test("the list, day and night, and the share window work", async ({ page }) => {
  await openCity(page);
  await page.getByRole("button", { name: "Night" }).click();
  await page.getByRole("button", { name: "Day" }).click();
  await page.getByRole("button", { name: "List" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "corner/shop" })).toBeVisible();
  await page.getByRole("button", { name: "City", exact: true }).click();
  await expectCity(page);

  await page.getByRole("button", { name: "Share" }).click();
  const share = page.getByRole("dialog", { name: "Share this city" });
  for (const name of ["The city of corner/shop at night", "Badge: Explore this repo as a city"]) {
    await expect.poll(() => share.getByRole("img", { name }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
  }
  await share.getByRole("button", { name: "Copy badge" }).click();
  expect(await copied(page)).toContain("/badge/corner/shop.svg");
  await page.keyboard.press("Escape");
  await expect(share).toBeHidden();
});

test("an old browser is asked to update, before anything is downloaded", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => void (r.url().endsWith("/api/analyze") && asked.push(r.url())));
  await page.addInitScript(() => void delete (window as { DecompressionStream?: unknown }).DecompressionStream);
  await page.goto("/corner/shop");
  await expect(page.getByRole("status")).toContainText("Your browser is too old to open this city.");
  await expect(page.getByRole("button", { name: "Try again" })).toBeHidden();
  expect(asked).toEqual([]);
});

test.describe("things that aren't there", () => {
  test.use({ expected: /status of 404/ });

  test("a repo that doesn't exist, and a page that doesn't", async ({ page }) => {
    await page.goto("/nobody/nothing");
    await expect(page.getByRole("status")).toContainText("Couldn't find nobody/nothing.");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await page.goto("/no/such/page");
    await expect(page.getByRole("heading", { name: "No such street" })).toBeVisible();
  });
});
