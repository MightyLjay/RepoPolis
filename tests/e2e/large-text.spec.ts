// For someone who chose "Very large" text in the settings of their browser: 24 pixels instead of 16.
import type { Locator, Page } from "@playwright/test";
import { ask, expect, openCity, panel, test } from "./browser.ts";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader", "--blink-settings=defaultFontSize=24"] } });

const sizeOf = (it: Locator) => it.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
const tooWide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

/** Every one of these has to lie inside the box, with all of its text. */
async function expectInside(box: Locator, parts: Locator) {
  const around = (await box.boundingBox())!;
  for (const part of await parts.all()) {
    const it = (await part.boundingBox())!, name = (await part.textContent())!;
    expect(it.x, name).toBeGreaterThanOrEqual(around.x);
    expect(it.x + it.width, name).toBeLessThanOrEqual(around.x + around.width);
    expect(await part.evaluate((element) => element.scrollWidth - element.clientWidth), `${name} is cut off`).toBeLessThan(2);
  }
}

test("large text from the settings of the browser makes the text and the panel larger", async ({ page }) => {
  await page.goto("/");
  expect(await sizeOf(page.locator("body"))).toBe(24);
  expect(await sizeOf(page.getByRole("heading", { level: 1 }))).toBeGreaterThan(54);
  expect(await tooWide(page)).toBeLessThanOrEqual(0);

  await openCity(page);
  await ask(page, "How is an order saved?");
  const answer = panel(page, "How is an order saved?");
  await expect(answer).toBeVisible();
  expect(await sizeOf(answer.getByRole("heading", { level: 2 }))).toBe(31.5);
  const box = (await answer.boundingBox())!;
  expect(box.width).toBe(564);
  // The city knows how wide the panel is, so no stop is behind it.
  await expect.poll(() => page.locator(".sign-stop:not(.gone)").count()).toBeGreaterThan(1);
  for (const sign of await page.locator(".sign-stop:not(.gone)").all()) expect((await sign.boundingBox())!.x).toBeLessThan(box.x);
});

test("with large text on a phone, every button of a tour is there", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCity(page);
  await page.getByRole("button", { name: "Take a first tour" }).click();
  await expectInside(page.locator(".panel"), page.locator(".panel-actions button"));
  await page.getByRole("button", { name: "Start the tour" }).click();
  await expect(page.getByRole("button", { name: "Next stop" })).toBeVisible();
  await expectInside(page.locator(".tour-bar"), page.locator(".tour-buttons button, .tour-caption"));
  expect(await tooWide(page)).toBeLessThanOrEqual(0);
});
