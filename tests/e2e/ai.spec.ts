// The same site with an AI key and a database, both pretended (see pretend.ts).
import { ask, copied, expect, expectCity, openCity, panel, pickFolder, test } from "./browser.ts";
import type { Page } from "@playwright/test";
import { SHOP } from "./project.ts";

test("the AI names the districts, and explains a file", async ({ page }) => {
  await openCity(page, "/corner/shop?file=src/checkout/pay.js");
  await expect(page.getByRole("button", { name: /Shop floor/ })).toBeAttached();
  const file = panel(page, "pay.js");
  await file.getByRole("button", { name: "Explain in plain English" }).click();
  await expect(file.getByRole("heading", { name: "The cashier" })).toBeVisible();
  await expect(file).toContainText("Written by AI. It can be wrong.");
});

test("one click explains every file in a folder, in the city and in the guide", async ({ page }) => {
  await openCity(page, "/corner/shop?folder=src");
  const folder = page.getByRole("complementary");
  await folder.getByRole("button", { name: "Explain these files in plain English" }).click();
  await expect(folder).toContainText("Charges the customer's card, then empties the cart.");
  await expect(folder).toContainText("Written by AI. It can be wrong.");
  await expect(folder).not.toContainText("Not a real file");
  await expect(folder.getByRole("listitem").filter({ hasText: "shop.js" }).first()).toContainText("What it does: open shop."); // the AI skipped it
  await folder.getByRole("button", { name: /pay\.js/ }).click();
  await expect(panel(page, "pay.js")).toContainText("Charges the customer's card, then empties the cart.");
  await expect(panel(page, "pay.js")).toContainText("Written by AI. It can be wrong.");
  await panel(page, "pay.js").getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "What is each file for?" }).click();
  const guide = page.getByRole("region", { name: "What each file is for" });
  await expect(guide).toContainText("Remembers what a customer wants to buy.");
  await guide.getByRole("searchbox").fill("customer's card");
  await expect(guide.getByRole("listitem")).toHaveCount(1);
  // The note above the folder is gone while searching, so each sentence says it itself. So does the city.
  await expect(guide.getByRole("listitem").getByText("AI", { exact: true })).toHaveAttribute("title", "Written by AI. It can be wrong.");
  await expect(guide.getByRole("listitem")).toContainText("AI Charges the customer's card"); // a space, for copying and for screen readers
  await guide.getByRole("searchbox").fill("open shop");
  await expect(guide.getByRole("listitem").first()).toContainText("shop.js");
  await expect(guide.getByRole("listitem").getByText("AI", { exact: true })).toHaveCount(0);
});

test("a folder with more than 40 files is explained in parts, until every file has its sentence", async ({ page }, info) => {
  const many = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`src/many/p${i}.js`, "export const x = 1;\n"]));
  const parts: number[] = [];
  page.on("request", (r) => void (r.url().endsWith("/api/purposes") && parts.push(r.postDataJSON().input.part)));
  await pickFolder(page, info.outputPath("shop"), { ...many, "README.md": "# Many" });
  await expectCity(page);
  await page.getByRole("button", { name: "What is each file for?" }).click();
  const guide = page.getByRole("region", { name: "What each file is for" });
  const folder = guide.getByRole("group").filter({ hasText: "45 files" });
  await folder.getByRole("button", { name: "Explain these files in plain English" }).click();
  await page.getByRole("dialog", { name: /Send parts of/ }).getByRole("button", { name: "Send and use AI" }).click();
  await folder.getByRole("button", { name: "Explain the other 5" }).click();
  await folder.getByRole("button", { name: "Show all 45" }).click();
  await expect(folder.getByRole("listitem").filter({ hasText: /Sells number \d+\./ })).toHaveCount(45);
  await expect(folder.getByRole("button", { name: /^Explain/ })).toHaveCount(0);
  expect(parts).toEqual([0, 1]);
});

test("a folder's files are only explained by AI after a yes", async ({ page }, info) => {
  const sent: string[] = [];
  page.on("request", (r) => void (r.method() === "POST" && sent.push(r.url())));
  await pickFolder(page, info.outputPath("shop"), SHOP);
  await expectCity(page);
  await page.getByRole("button", { name: "What is each file for?" }).click();
  const guide = page.getByRole("region", { name: "What each file is for" });
  await guide.getByRole("button", { name: "Explain these files in plain English" }).first().click();
  const window = page.getByRole("dialog", { name: /Send parts of/ });
  await window.getByRole("button", { name: "Keep it on my computer" }).click();
  expect(sent).toEqual([]);
  await expect(guide).toContainText("What it does: open shop."); // the guide works without it
  await guide.getByRole("group").filter({ hasText: "cart/cart.js" }).getByRole("button", { name: "Explain these files in plain English" }).click();
  await window.getByRole("button", { name: "Send and use AI" }).click();
  await expect(guide).toContainText("Written by AI. It can be wrong.");
  await expect(guide).toContainText("Remembers what a customer wants to buy.");
  expect(sent.some((url) => url.endsWith("/api/purposes"))).toBe(true);
});

test("an answer has a tour and a diagram, and its short link opens for someone else", async ({ page, browser, baseURL }) => {
  const question = "How does a customer pay?";
  await openCity(page);
  await ask(page, question);
  const answer = panel(page, question);
  await expect(answer).toContainText("The shop charges the card first.");
  await expect(answer).toContainText("The front door");
  await expect(answer).not.toContainText("Not a real file");
  await expect(answer.locator("figure svg")).toContainText("Charge the card");

  await answer.getByRole("button", { name: "Copy tour link" }).click();
  await expect.poll(() => copied(page)).toMatch(/\?ref=c{40}&tour=\d+-[0-9a-f]{24}$/);
  const stranger = await browser.newPage({ baseURL });
  await stranger.goto((await copied(page))!);
  await expect(panel(stranger, question)).toContainText("Someone asked this and shared the answer.");
  await expect(panel(stranger, question)).toContainText("The shop charges the card first.");
  await stranger.close();

  // A box in the diagram leads to its file.
  await answer.locator("figure g.node", { hasText: "Charge the card" }).click();
  await expect(panel(page, "pay.js")).toBeVisible();
});

/** The page asks the server whether there's an AI. With this, it only hears back when the test says so, as on a slow connection. */
async function hearLate(page: Page): Promise<() => void> {
  let hear = () => {};
  const heard = new Promise<void>((go) => (hear = go));
  await page.route("**/api/ai", async (route) => {
    await heard;
    await route.fallback();
  });
  return hear;
}
const WAITING = "Reading the files this is about.";

test("a click before the page knows about the AI still gets the AI's answer", async ({ page }) => {
  const hear = await hearLate(page);
  await page.goto("/corner/shop");
  await page.getByRole("button", { name: "Take a first tour" }).click();
  const answer = panel(page, "How does this project work, from start to finish?");
  await expect(answer).toContainText(WAITING);
  hear();
  await expect(answer).toContainText("The shop charges the card first.");
  await expect(answer).toContainText("Written by AI");
});

test("a question that early takes the place of a shared tour", async ({ page }) => {
  await openCity(page);
  await ask(page, "How does a customer pay?");
  await page.getByRole("button", { name: "Copy tour link" }).click();
  await expect.poll(() => copied(page)).toContain("&tour=");
  const link = (await copied(page))!;
  await page.goto("about:blank");

  const hear = await hearLate(page);
  await page.goto(link);
  await expect(panel(page, "How does a customer pay?")).toContainText("Someone asked this and shared the answer.");
  await ask(page, "Where is the cart?");
  await expect(panel(page, "Where is the cart?")).toContainText(WAITING);
  await expect(panel(page, "How does a customer pay?")).toBeHidden();
  hear();
  await expect(panel(page, "Where is the cart?")).toContainText("Written by AI");
});

for (const choice of ["Send and use AI", "Keep it on my computer"]) {
  test(`a question that early about a folder still asks first: ${choice}`, async ({ page }, info) => {
    const sent: string[] = [];
    page.on("request", (r) => void (r.method() === "POST" && sent.push(r.url())));
    const hear = await hearLate(page);
    await pickFolder(page, info.outputPath("shop"), SHOP);
    const question = "How does a customer pay?";
    await ask(page, question);
    await expect(panel(page, question)).toContainText(WAITING);
    hear();
    const window = page.getByRole("dialog", { name: /Send parts of/ });
    await expect(window).toBeVisible();
    expect(sent).toEqual([]);
    await window.getByRole("button", { name: choice }).click();
    const withAi = choice === "Send and use AI";
    await expect(panel(page, question)).toContainText(withAi ? "Written by AI" : "without AI");
    expect(sent.length > 0).toBe(withAi);
  });
}

test.describe("when the AI is down", () => {
  test.use({ expected: /status of 502/ });

  test("the visitor is told, and gets an answer from the map", async ({ page }) => {
    await openCity(page);
    await ask(page, "Is the AI down? Where is the cart?");
    const answer = panel(page, "Is the AI down? Where is the cart?");
    await expect(answer).toContainText("The AI didn't answer.");
    await expect(answer).toContainText("cart.js");
  });
});

test("a folder's code is only sent to the AI after a yes, and never its secrets", async ({ page }, info) => {
  const sent: string[] = [];
  page.on("request", (r) => void (r.method() === "POST" && sent.push(r.postData() ?? "")));
  await pickFolder(page, info.outputPath("shop"), { ...SHOP, ".env": "API_KEY=very-secret" });
  await expectCity(page);
  const question = "How does a customer pay?";
  await ask(page, question);
  const window = page.getByRole("dialog", { name: /Send parts of/ });
  await window.getByRole("button", { name: "Keep it on my computer" }).click();
  await expect(panel(page, question)).toBeVisible();
  expect(sent).toEqual([]);

  await panel(page, question).getByRole("button", { name: /AI/ }).click();
  await window.getByRole("button", { name: "Send and use AI" }).click();
  await expect(panel(page, question)).toContainText("The shop charges the card first.");
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.join()).toContain("addToCart");
  expect(sent.join()).not.toContain("very-secret");
});
