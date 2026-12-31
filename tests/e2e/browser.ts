// What every browser test shares: a page that may only reach our own site and a pretend GitHub, and that fails the
// test when anything goes wrong in it, such as an error or something the security headers refuse.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { SHOP } from "./project.ts";

interface Extras {
  /** Errors a test causes on purpose, such as the browser's own note about a 404. */
  expected: RegExp | null;
}

export const test = base.extend<Extras>({
  expected: [null, { option: true }],
  page: async ({ page, baseURL, expected }, run, info) => {
    const problems: string[] = [];
    const problem = (text: string) => void (expected?.test(text) || problems.push(text));
    page.on("console", (m) => m.type() === "error" && problem(m.text()));
    page.on("pageerror", (err) => problem(String(err)));
    await page.context().route("**/*", (route) => {
      const url = new URL(route.request().url());
      // A visitor of their own for each test, so the limits per visitor don't add up over the tests.
      if (url.origin === baseURL) return route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": `test-${info.testId}` } });
      if (url.hostname === "raw.githubusercontent.com") {
        const body = SHOP[url.pathname.split("/").slice(4).join("/")];
        const headers = { "access-control-allow-origin": "*", "content-type": url.pathname.endsWith(".png") ? "image/png" : "text/plain; charset=utf-8" };
        return body === undefined ? route.fulfill({ status: 404, headers }) : route.fulfill({ body, headers });
      }
      problem(`The page asked for ${url}`);
      return route.abort();
    });
    // Copying goes here, not to the clipboard of whoever runs the tests.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void ((window as { copied?: string }).copied = text) } });
    });
    await run(page);
    expect(problems, "errors in the page").toEqual([]);
  },
});

export { expect };

export const copied = (page: Page) => page.evaluate(() => (window as { copied?: string }).copied);
export const searchBox = (page: Page) => page.getByRole("combobox", { name: "Ask a question, or search files and functions" });
export const panel = (page: Page, title: string) => page.getByRole("complementary", { name: title });

export async function ask(page: Page, question: string): Promise<void> {
  await searchBox(page).fill(question);
  await searchBox(page).press("Enter");
}

/** Waits until the 3D view has drawn something: an empty canvas has one colour, a city has hundreds. */
export async function expectCity(page: Page): Promise<void> {
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible({ timeout: 30_000 }); // the first page after a start can take a while on a busy computer
  await expect.poll(() => coloursOf(canvas), { message: "colours in the city", timeout: 30_000 }).toBeGreaterThan(200);
}

async function coloursOf(what: Locator): Promise<number> {
  const png = (await what.screenshot()).toString("base64");
  return what.page().evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const picture = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const pen = canvas.getContext("2d")!;
    pen.drawImage(picture, 0, 0);
    return new Set(new Uint32Array(pen.getImageData(0, 0, picture.width, picture.height).data.buffer)).size;
  }, png);
}

/** Opens the city of the made-up shop, which the pretend GitHub serves under any name. */
export async function openCity(page: Page, address = "/corner/shop"): Promise<void> {
  await page.goto(address);
  await expect(page.getByRole("heading", { level: 1, name: "corner/shop" })).toBeVisible();
  await expectCity(page);
}

/** Picks a folder with these files, on the start page. The browser's own folder window can't be driven, so the folder goes to the page's input. */
export async function pickFolder(page: Page, folder: string, files: Record<string, string | Buffer>): Promise<void> {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(folder, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles(folder);
  await expect(page).toHaveURL("/folder", { timeout: 30_000 }); // reading the files can take a while on a busy computer
}
