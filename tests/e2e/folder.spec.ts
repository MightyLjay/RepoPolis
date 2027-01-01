// A folder from the visitor's own computer: read by a worker, with WebAssembly, and never sent anywhere.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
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

test("a file in a language that isn't read doesn't claim that nothing uses it", async ({ page }, info) => {
  await pickFolder(page, info.outputPath("plugin"), { "README.md": "# My plugin", "init.lua": 'local text = require("text")\n', "text.lua": "return {}\n", "settings.json": "{}\n" });
  await expectCity(page);
  const open = async (name: string) => {
    await searchBox(page).fill(name);
    await page.getByRole("option", { name }).first().click();
    await expect(panel(page, name)).toContainText("1 line.");
    return panel(page, name);
  };
  const nobody = "No other file in this project uses it directly.";
  await expect(await open("text.lua")).toContainText("RepoPolis doesn't read this kind of file, so it can't tell what uses it.");
  await expect(panel(page, "text.lua")).not.toContainText(nobody);
  await expect(await open("README.md")).not.toContainText(nobody); // another document can have a link to it
  await expect(await open("settings.json")).toContainText(nobody);

  // Nor does the list, where the arrow keys go from file to file.
  await page.getByRole("button", { name: "List" }).click();
  const said: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.getByRole("group", { name: /^Files in / }).press("ArrowRight");
    said.push((await page.locator(".district .details").innerText()).replace(/\s+/g, " "));
  }
  expect(said.sort()).toEqual(["README.md 1 line", "init.lua 1 line", "settings.json 1 line, used by 0 files", "text.lua 1 line"]);
});

test("a reload forgets the folder, and says why", async ({ page }) => {
  await page.goto("/folder");
  await expect(page.getByRole("heading", { name: "No folder open" })).toBeVisible();
});

for (const [device, width, height] of [["a small phone", 320, 640], ["a laptop", 1366, 768]] as const) {
  test(`on ${device}, no name is so long that a part of it can't be read`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const spoken = "loaves_of_every_baker_are_kept_apart_until_they_are_paid", typed = "k" + "e".repeat(24) + "p" + "t".repeat(24);
    await pickFolder(page, info.outputPath("names"), {
      [`src/${spoken}.py`]: `def ${spoken}_and_then_some():\n    pass\n\ndef bread_${typed}():\n    pass\n`,
      "src/loaves_of_today.py": `from ${spoken} import ${spoken}_and_then_some\n\ndef loaves_of_${spoken}():\n    pass\n`,
      [`src/loaves_${typed}.py`]: `"""The loaves of https://example.com/${typed}/${typed}."""\nimport loaves_of_today\n\ndef loaves_${typed}():\n    """Bakes https://example.com/${typed}/${typed}."""\n    pass\n`,
    });
    await expectCity(page);
    await expect(page.getByRole("img", { name: /^A 3D city with 3 buildings/ })).toBeVisible(); // Windows leaves out a file whose whole path is too long
    /** Every line of text that goes on past the edge of its box, where nobody can read it. One that ends in "…" says itself that there's more. */
    const cutOff = (box: Locator) => box.evaluate((root) => {
      const edge = root.getBoundingClientRect().right, found: string[] = [], texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const range = document.createRange(), by = texts.currentNode.parentElement!;
        if (by.closest("pre, svg, .visually-hidden") || getComputedStyle(by).textOverflow === "ellipsis") continue;
        range.selectNodeContents(texts.currentNode);
        if (Array.from(range.getClientRects()).some((line) => line.width > 1 && line.right > edge)) found.push(`${by.className || by.tagName}: ${texts.currentNode.textContent}`);
      }
      return found;
    });
    const question = "Where are the loaves?", answer = panel(page, question);
    await ask(page, question);
    for (const name of [spoken, typed]) await expect(answer.locator(".stop-caption").filter({ hasText: name }).first()).toBeVisible();
    const stops = await answer.locator(".stop-caption").count();
    expect.soft(await cutOff(answer), "in the answer").toEqual([]);

    await answer.getByRole("button", { name: "Start the tour" }).click();
    const card = page.locator(".tour-bar");
    for (let stop = 1; stop <= stops; stop++) {
      await expect(card).toContainText(`Stop ${stop} of ${stops}`);
      expect.soft(await cutOff(card), `at stop ${stop}`).toEqual([]);
      await card.getByRole("button", { name: stop < stops ? "Next stop" : "Finish" }).click();
    }
    await ask(page, `What does loaves_${typed} do?`);
    await expect(page.locator(".panel .lead").first()).toContainText(typed);
    expect.soft(await cutOff(page.locator(".panel")), "in an answer that names a function").toEqual([]);
    for (const name of [spoken, `loaves_${typed}`]) {
      await searchBox(page).fill(`${name.slice(0, 20)}`);
      await page.getByRole("option").filter({ hasText: `${name}.py` }).first().click();
      await expect(panel(page, `${name}.py`)).toBeVisible();
      expect.soft(await cutOff(page.locator(".panel")), `about ${name}`).toEqual([]);
    }
    await page.getByRole("button", { name: "List", exact: true }).click();
    await page.getByRole("button", { name: "What is each file for?" }).or(page.locator(".file-guide summary")).first().click();
    expect.soft(await cutOff(page.locator(".list-page")), "in the list").toEqual([]);
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 700 } });

  test("a long file name fits in the search list and in the code window", async ({ page }, info) => {
    const names = ["0001_audit_log_append_only_for_the_counter.sql", "AComponentWithAnUnreasonablyLongFileNameThatNobodyWants.js"];
    await pickFolder(page, info.outputPath("shop"), Object.fromEntries(names.map((name) => [`database/steps/${name}`, "SELECT 1;"])));
    await expectCity(page);
    for (const name of names) {
      await searchBox(page).fill(name);
      const found = page.getByRole("option").filter({ hasText: "database/steps/" });
      await expect(found).toBeVisible();
      const list = page.getByRole("listbox");
      expect(await list.evaluate((e) => e.scrollWidth - e.clientWidth), "the search list has nothing beside it").toBe(0);
      // A name that doesn't fit ends in "…". Cut off by the edge, it would look like the whole name.
      const { edge, end } = await found.evaluate((e) => ({ edge: e.getBoundingClientRect().right, end: e.querySelector("strong")!.getBoundingClientRect().right }));
      expect(end).toBeLessThanOrEqual(edge);
      await found.click();

      await panel(page, name).getByRole("button", { name: "Show code" }).click();
      const dialog = page.getByRole("dialog", { name: `Code of database/steps/${name}` });
      await expect(dialog).toContainText("SELECT 1;");
      expect(await dialog.evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollLeft]), "the code window has nothing beside it").toEqual([0, 0]);
      const [frame, title, close, path] = await Promise.all([dialog, dialog.getByRole("heading", { name }), dialog.getByRole("button", { name: "Close" }), dialog.locator("header .path")].map(async (part) => (await part.boundingBox())!));
      expect(title.x).toBeGreaterThan(frame.x);
      expect(title.x + title.width).toBeLessThanOrEqual(close.x);
      expect(close.x + close.width).toBeLessThan(frame.x + frame.width);
      expect(path.width, "the folder can be read").toBeGreaterThan(120);
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
    }
  });

  test("two functions with the same name can be told apart in the search list", async ({ page }, info) => {
    const add = (what: string) => `export function addBread() {\n  return "${what}";\n}\n`;
    await pickFolder(page, info.outputPath("twins"), { "web/basket/index.js": add("in the shop"), "admin/basket/index.js": `${add("in the office")}if (document.title) {\n  const addBread = () => 1;\n}\n` });
    await expectCity(page);
    await searchBox(page).fill("addBread");
    const found = page.getByRole("option").filter({ hasNotText: /^Ask/ });
    await expect(found).toHaveText([/web\/basket\/index\.js$/, /line 1 in admin\/basket\/index\.js$/, /line 5 in admin\/basket\/index\.js$/]);
    await found.nth(1).click();
    await expect(panel(page, "index.js")).toContainText("admin/basket/index.js");
  });

  test("ten functions with the same name leave room for other results in the search list", async ({ page }, info) => {
    const method = (i: number) => `  public void Execute(${Array.from({ length: i }, (_, j) => `int n${j}`).join(", ")}) {}\n`;
    const others = Object.fromEntries(["Cache", "Retry", "Timeout"].map((name) => [`src/${name}.cs`, `public class ${name} {\n${method(0)}  public void ExecuteLater() {}\n}\n`]));
    await pickFolder(page, info.outputPath("policies"), { "src/Policy.cs": `public class Policy {\n${Array.from({ length: 10 }, (_, i) => method(i)).join("")}}\n`, ...others });
    await expectCity(page);
    await searchBox(page).fill("execute");
    const found = page.getByRole("option").filter({ hasNotText: /^Ask/ });
    await expect(found.filter({ hasText: "Policy.Execute" })).toHaveText([/Policy\.cs, 10 times$/]);
    for (const name of Object.keys(others)) await expect(found.filter({ hasText: name.slice(4) })).toHaveCount(2);
    await found.filter({ hasText: "Policy.Execute" }).click();
    await expect(panel(page, "Policy.cs")).toContainText("11 pieces inside this file");
  });

  test("stops of a tour with the same file name can be told apart", async ({ page }, info) => {
    await pickFolder(page, info.outputPath("packages"), {
      "packages/web/src/index.js": 'import { pay } from "../../pay/src/index.js";\nimport { bake } from "../../bread/src/index.js";\npay(bake());\n',
      "packages/pay/src/index.js": 'import { bake } from "../../bread/src/index.js";\nexport function pay() {\n  return bake();\n}\n',
      "packages/bread/src/index.js": "export function bake() {}\n",
    });
    await expectCity(page);
    await page.getByRole("button", { name: "Take a first tour" }).click();
    const files = page.locator(".stops .path");
    await expect(files.first()).toHaveText("web/src/index.js");
    expect((await files.allInnerTexts()).sort()).toEqual(["bread/src/index.js", "pay/src/index.js", "web/src/index.js"]);
    await page.getByRole("button", { name: "Start the tour" }).click();
    await expect(page.getByRole("region", { name: "Guided tour" })).toContainText("web/src/index.js");
  });

  test("the list keeps its margin on the smallest phones", async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await pickFolder(page, info.outputPath("shop"), SHOP);
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByRole("heading", { name: "What each file is for" })).toBeVisible();
    const reach = await page.locator(".results > *").evaluateAll((all) => Math.max(...all.map((e) => e.getBoundingClientRect().right)));
    expect(reach, "as far from the right edge as from the left one").toBeLessThanOrEqual(300);
  });
});

test("a small project suggests a question about itself, and a click answers it", async ({ page }, info) => {
  const def = (name: string) => `def ${name}():\n    return 1\n`;
  await pickFolder(page, info.outputPath("hospital"), { "README.md": "# Hospital\n", "hospital.py": ["connect", "add_patient", "clear_form"].map(def).join("\n\n") });
  await expectCity(page);
  await searchBox(page).click();
  await page.getByRole("option", { name: "How is a patient added?" }).click();
  await expect(panel(page, "How is a patient added?")).toContainText("Look at add_patient on line 5.");
});

/** The scripts that the start page asks for in its HTML. What it asks for later isn't one of them. */
const firstScripts = async (page: Page) => [...new Set((await (await page.request.get("/")).text()).match(/\/_next\/static\/[^"]+\.js/g))];

test("the form of the start page doesn't wait for the code of the city and the folders", async ({ page }) => {
  const code = (await Promise.all((await firstScripts(page)).map(async (path) => (await page.request.get(path)).text()))).join("\n");
  expect(code).toContain("See any codebase as a city");
  for (const later of ["Your browser couldn't open that folder", "This city is RepoPolis"]) expect(code).not.toContain(later);
});

test.describe("when only the first part of the start page arrives", () => {
  test.use({ expected: /Failed to load resource|Failed to load chunk|ChunkLoadError/ });
  test("the form works, and a folder says what to do", async ({ page }, info) => {
    const first = await firstScripts(page);
    // Taking this rule away again would trip over a request that's still on its way.
    let online = false;
    await page.route("**/_next/static/**/*.js", (route) => (online || first.includes(new URL(route.request().url()).pathname) ? route.fallback() : route.abort("internetdisconnected")));
    await page.goto("/");
    await page.getByRole("textbox", { name: "GitHub link" }).fill("https://example.com/nothing");
    await page.getByRole("button", { name: "Build the city" }).click();
    await expect(page.getByText("Use a link like github.com/owner/repo")).toBeVisible();

    const folder = info.outputPath("hospital");
    await mkdir(folder, { recursive: true });
    await writeFile(`${folder}/hospital.py`, "def add_patient():\n    return 1\n");
    await page.locator("input[type=file]").setInputFiles(folder);
    await expect(page.getByText("The folder reader couldn't start. Check your connection and try again.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pick a folder" })).toBeEnabled();

    // And that's all you have to do.
    online = true;
    await page.locator("input[type=file]").setInputFiles(folder);
    await expect(page).toHaveURL("/folder", { timeout: 30_000 });
  });
});
