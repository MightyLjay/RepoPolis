// A folder from the visitor's own computer: read by a worker, with WebAssembly, and never sent anywhere.
import { readFile } from "node:fs/promises";
import type { RepoMap } from "../../lib/types.ts";
import { ask, expect, expectCity, panel, pickFolder, searchBox, test } from "./browser.ts";
import { SHOP } from "./project.ts";

test("a picked folder becomes a city, and none of it leaves the computer", async ({ page }, info) => {
  const sent: string[] = [];
  page.on("request", (r) => void (r.method() !== "GET" && sent.push(r.url())));
  await pickFolder(page, info.outputPath("shop"), { ...SHOP, ".env": "API_KEY=very-secret" });
  await expect(page.getByRole("heading", { level: 1, name: "shop" })).toBeVisible();
  await expectCity(page);
  await searchBox(page).fill("pay.js");
  await page.getByRole("option", { name: /pay\.js.*src\/checkout/ }).click();
  await panel(page, "pay.js").getByRole("button", { name: "Show code" }).click();
  await expect(page.getByRole("dialog", { name: "Code of src/checkout/pay.js" })).toContainText("new Stripe().charge(card);");
  await page.keyboard.press("Escape");
  await ask(page, "Where is the cart?");
  await expect(panel(page, "Where is the cart?")).toContainText("cart.js");

  // The code was read by the real parser. When that can't start, the map still comes, made by plain text search.
  await page.getByRole("button", { name: "List" }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download map data" }).click()]);
  const map: RepoMap = JSON.parse(await readFile(await saved.path(), "utf8"));
  const code = map.files.filter((f) => f.path.endsWith(".js"));
  expect(code.map((f) => `${f.path}: ${f.parsedBy}`)).toEqual(code.map((f) => `${f.path}: tree-sitter`));
  expect(code).toHaveLength(5);
  expect(JSON.stringify(map)).not.toContain("very-secret");
  expect(sent).toEqual([]);
});

test("a folder with only pictures gets a city, but no tour", async ({ page }, info) => {
  await pickFolder(page, info.outputPath("photos"), { "a.png": SHOP["images/logo.png"], "trip/b.png": SHOP["images/logo.png"] });
  await expectCity(page);
  await expect(page.getByRole("button", { name: "Take a first tour" })).toBeHidden();
  await expect(page.getByRole("button", { name: "What is each file for?" })).toBeVisible();
  await ask(page, "How does this work?");
  await expect(panel(page, "How does this work?")).toContainText("there's no tour");
});

test("a reload forgets the folder, and says why", async ({ page }) => {
  await page.goto("/folder");
  await expect(page.getByRole("heading", { name: "No folder open" })).toBeVisible();
});
