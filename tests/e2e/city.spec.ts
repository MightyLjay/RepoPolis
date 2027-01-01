// Walks through the site as a visitor would, on a server with no AI key and no database.
import type { Locator, Page } from "@playwright/test";
import { ask, copied, expect, expectCity, openCity, panel, pickFolder, searchBox, test } from "./browser.ts";
import { SHOP } from "./project.ts";
import { pack } from "../../lib/share.ts";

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

/** Where the signs of a tour's stops are in the picture. */
const signsOfStops = (page: Page) => page.locator(".sign-stop:not(.gone) button").evaluateAll((signs) => signs.map((sign) => {
  const { x, y } = sign.getBoundingClientRect();
  return { name: sign.textContent, x: Math.round(x), y: Math.round(y) };
}).sort((a, b) => a.name!.localeCompare(b.name!)));

/** The signs come one after the other. So the picture is only ready when it has been the same three times in a row. */
async function stillSigns(page: Page) {
  const seen: string[] = [];
  await expect(async () => {
    await page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); });
    seen.push(JSON.stringify(await signsOfStops(page)));
    expect(seen.length > 2 && new Set(seen.slice(-3)).size === 1, "the camera is there, with all signs").toBe(true);
  }).toPass({ intervals: [300] });
  return signsOfStops(page);
}

for (const [size, width, height] of [["a phone", 390, 844], ["a laptop", 1366, 768]] as const) {
  test(`on ${size}, a tour shows all of its stops again when it ends, also with Escape and with Back`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openCity(page);
    await page.getByRole("button", { name: "Take a first tour" }).click();
    const places = () => signsOfStops(page);
    const before = await stillSigns(page);
    expect(before.length).toBeGreaterThan(2);
    const ways = { Finish: () => page.getByRole("button", { name: "Finish" }).click(), Escape: () => page.keyboard.press("Escape"), Back: () => page.goBack() };
    for (const [way, end] of Object.entries(ways)) {
      await page.getByRole("button", { name: "Start the tour" }).click();
      const next = page.getByRole("button", { name: "Next stop" });
      while (await next.isVisible()) await next.click();
      await expect.poll(places).not.toEqual(before);
      await end();
      await expect(page.getByRole("button", { name: "Start the tour" })).toBeVisible();
      await expect.poll(places, { message: `after ${way}`, timeout: 4000 }).toEqual(before);
    }
  });
}

test("closing a file brings the camera back to the answer behind it, or to the stop you were at", async ({ page }) => {
  await openCity(page);
  await ask(page, "Where is the cart?");
  const all = await stillSigns(page);
  expect(all.length).toBeGreaterThan(1);
  const box = page.locator("aside svg g.node").first();
  const close = { "the cross": () => page.getByRole("button", { name: "Close", exact: true }).click(), Escape: () => page.keyboard.press("Escape"), Back: () => page.goBack() };
  for (const [way, end] of Object.entries(close)) {
    await box.click();
    await expect(page).toHaveURL(/\?file=/);
    await expect.poll(() => signsOfStops(page)).not.toEqual(all);
    await end();
    await expect(page.getByRole("button", { name: "Start the tour" })).toBeVisible();
    await expect.poll(() => signsOfStops(page), { message: `after ${way}`, timeout: 4000 }).toEqual(all);
  }

  // In the middle of a tour, it's the stop again.
  await page.getByRole("button", { name: "Start the tour" }).click();
  await page.getByRole("button", { name: "Next stop" }).click();
  const here = () => page.locator(".sign-building:not(.gone) button").evaluateAll((signs) => signs.map((sign) => [sign.textContent, Math.round(sign.getBoundingClientRect().y)].join(" at ")));
  await stillSigns(page);
  const stop = await here();
  expect(stop).toHaveLength(1);
  for (const [way, end] of Object.entries(close)) {
    await page.getByRole("button", { name: "Look inside" }).click();
    await expect(page).toHaveURL(/\?file=/);
    await expect.poll(here).not.toEqual(stop);
    await end();
    await expect(page.getByRole("button", { name: "Look inside" })).toBeVisible();
    await expect.poll(here, { message: `after ${way}`, timeout: 4000 }).toEqual(stop);
  }
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("button", { name: "City", exact: true }).click();
  await expect.poll(here, { message: "after the list", timeout: 9000 }).toEqual(stop);
});

test("on a phone, every stop of a tour has a sign with its number", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCity(page);
  await page.getByRole("button", { name: "Take a first tour" }).click();
  const stops = await page.locator(".stops > li").count();
  expect(stops).toBeGreaterThan(3);
  // Two of them stand close together at the top, with no room above for another sign.
  const numbers = () => page.locator(".sign-stop:not(.gone) button").evaluateAll((signs) => signs.map((sign) => parseInt(sign.textContent!, 10)).sort((a, b) => a - b));
  await expect.poll(numbers).toEqual(Array.from({ length: stops }, (_, i) => i + 1));
  const boxes = await page.locator(".sign-stop:not(.gone) button").evaluateAll((signs) => signs.map((sign) => sign.getBoundingClientRect().toJSON() as DOMRect));
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, "no two signs overlap").toBe(true)));
});

test("without AI, a question is answered from the map, with a diagram", async ({ page }) => {
  await openCity(page);
  await ask(page, "Where is the cart?");
  await expect(panel(page, "Where is the cart?")).toContainText("cart.js");
  await expect(panel(page, "Where is the cart?").locator("figure svg")).toBeVisible();
  await ask(page, "How does the zorblax quaffle?");
  await expect(panel(page, "How does the zorblax quaffle?")).toContainText("No file or function name matches your question.");
  await ask(page, "Where is the zorblax?");
  await expect(panel(page, "Where is the zorblax?")).toContainText("No file or function name matches your question.");
});

test("while a diagram is on its way, the list of stops stays in its place", async ({ page }) => {
  // Someone who saves data gets no code before it's needed.
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
  let isSlow = false;
  const waiting: (() => void)[] = [];
  await page.route("**/_next/static/chunks/**", async (route) => {
    if (isSlow) await new Promise<void>((goOn) => waiting.push(goOn));
    await route.fallback();
  });
  await openCity(page);
  await page.waitForTimeout(4000); // longer than it takes for the code to come early
  isSlow = true;
  await ask(page, "Where is the cart?");
  const figure = page.locator("figure.diagram"), list = panel(page, "Where is the cart?").getByRole("heading", { name: "Stops on the tour" });
  await expect.poll(() => waiting.length, { message: "the drawing waits for its code" }).toBeGreaterThan(0);
  const place = async () => (await list.boundingBox())!.y - (await figure.boundingBox())!.y;
  const before = await place();
  const note = () => figure.locator("> div").evaluate((box) => [getComputedStyle(box, "::before").content, getComputedStyle(box, "::before").opacity].join(" "));
  await expect.poll(note).toBe('"Drawing the diagram…" 1');
  isSlow = false;
  for (const goOn of waiting) goOn();
  await expect(figure.locator("svg")).toBeVisible();
  expect(Math.abs((await place()) - before), "how far the list moves, in pixels").toBeLessThan(25);
  expect(await note()).not.toContain("Drawing");
});

test("the first diagram doesn't have to wait for a download", async ({ page }) => {
  let isCounting = false, done = 0;
  const early = new Set<string>();
  const isCode = (url: string) => url.includes("/_next/static/chunks/");
  page.on("request", (r) => void (isCounting && isCode(r.url()) && early.add(r.url())));
  page.on("requestfinished", (r) => void (early.has(r.url()) && done++));
  await page.goto("/corner/shop");
  await expect(page.locator("canvas")).toBeVisible({ timeout: 30_000 });
  isCounting = true;
  await expect.poll(async () => {
    const before = early.size;
    await page.waitForTimeout(1500);
    return before > 3 && early.size === before && done === before;
  }, { message: "the code for diagrams comes by itself", timeout: 30_000 }).toBe(true);
  const came = early.size;
  await ask(page, "Where is the cart?");
  await expect(page.locator("figure.diagram svg")).toBeVisible();
  expect(early.size, "nothing left to download").toBe(came);
});

test("a diagram keeps every name whole, in letters you can read", async ({ page }, info) => {
  const others = ["StaffRequestTimeline", "StaffNotifications", "StaffTranslations", "StaffPermissions", "useStaffSession"];
  const project: Record<string, string> = Object.fromEntries(others.map((name) => [`staff/${name}.ts`, `export function ${name}() {}\n`]));
  project["staff/StaffDashboard.tsx"] = `${others.map((name) => `import { ${name} } from "./${name}";`).join("\n")}\n\nexport function StaffDashboard() {\n  return <p>${others.length}</p>;\n}\n`;
  await pickFolder(page, info.outputPath("office"), project);
  await expectCity(page);
  await ask(page, "What does the staff dashboard use?");
  const drawing = page.locator("figure.diagram svg");
  await expect(drawing).toBeVisible();
  const seen = await drawing.evaluate((svg: SVGSVGElement) => ({
    names: [...svg.querySelectorAll("g.node")].map((box) => [...box.querySelectorAll(".text-outer-tspan")].map((line) => line.textContent).join("|")),
    letters: (parseFloat(getComputedStyle(svg.querySelector("g.node text")!).fontSize) * svg.getBoundingClientRect().width) / svg.viewBox.baseVal.width,
    behindText: getComputedStyle(svg.querySelector(".edgeLabel rect")!).opacity,
    sticksOut: svg.closest("figure")!.scrollWidth - svg.closest("figure")!.clientWidth,
  }));
  expect(seen.names).toContain("StaffDashboard.tsx");
  expect(seen.names.length).toBeGreaterThan(3);
  expect(seen.names.filter((name) => name.includes("|")), "names cut in two").toEqual([]);
  expect(seen.letters, "height of the letters in pixels").toBeGreaterThanOrEqual(10.9);
  expect(seen.behindText, "the arrow doesn't run through its text").toBe("1");
  expect(seen.sticksOut).toBeLessThanOrEqual(0);
});

test("a diagram writes the brackets and signs in a file's name as they are", async ({ page }, info) => {
  const shows = 'import { price } from "../$price";\n\nexport default function PricePage() {\n  return <p>{price}</p>;\n}\n';
  await pickFolder(page, info.outputPath("shop"), { "shop/$price.ts": "export const price = 1;\n", "shop/[id]/page.tsx": shows, "shop/[...all]/page.tsx": shows, "shop/{old}/page.tsx": shows, "shop/@50%/page.tsx": shows });
  await expectCity(page);
  await ask(page, "Where is the price?");
  const drawing = page.locator("figure.diagram svg");
  await expect(drawing).toBeVisible();
  const names = await drawing.evaluate((svg) => [...svg.querySelectorAll("g.node")].map((box) => [...box.querySelectorAll(".text-outer-tspan")].map((line) => line.textContent).join("")).sort());
  expect(names).toEqual(["$price.ts", "@50%/page.tsx", "[...all]/page.tsx", "[id]/page.tsx", "{old}/page.tsx"]);
  await drawing.locator("g.node", { hasText: "[id]" }).click();
  await expect(panel(page, "page.tsx")).toContainText("shop/[id]/page.tsx");
});

for (const [device, width, height] of [["a phone", 412, 839], ["a laptop", 1366, 768]] as const) {
  test(`on ${device}, a diagram with long names that use each other isn't cut off`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const uses: Record<string, string[]> = {
      Controller: ["Repository", "Presenter", "Validator", "Notifier"], Presenter: ["Formatter", "Repository"], Notifier: ["Formatter", "Repository"], Validator: ["Repository"], Formatter: [], Repository: [],
    };
    const project = Object.fromEntries(Object.entries(uses).map(([name, others]) => [
      `src/OrderHistory${name}.ts`, `${others.map((other) => `import { make${other} } from "./OrderHistory${other}";\n`).join("")}export function make${name}() {\n  return [${others.map((other) => `make${other}()`).join(", ")}];\n}\n`,
    ]));
    await pickFolder(page, info.outputPath("orders"), project);
    await expectCity(page);
    await ask(page, "How does the order history work?");
    const drawing = page.locator("figure.diagram svg");
    await expect(drawing).toBeVisible();
    const seen = await drawing.evaluate((svg: SVGSVGElement) => ({
      names: [...svg.querySelectorAll("g.node")].map((box) => [...box.querySelectorAll(".text-outer-tspan")].map((line) => line.textContent).join("")).sort(),
      letters: (parseFloat(getComputedStyle(svg.querySelector("g.node text")!).fontSize) * svg.getBoundingClientRect().width) / svg.viewBox.baseVal.width,
      outOfSight: svg.parentElement!.scrollWidth - svg.parentElement!.clientWidth,
      words: [...svg.querySelectorAll(".edgeLabel text")].filter((text) => text.textContent).length,
    }));
    expect(seen.outOfSight, "part of the drawing that's out of sight").toBeLessThanOrEqual(0);
    expect(seen.names).toEqual(Object.keys(uses).map((name) => `OrderHistory${name}.ts`).sort());
    expect(seen.letters, "height of the letters in pixels").toBeGreaterThanOrEqual(10.9);
    // What the arrows mean is on every arrow, or once below the drawing.
    await expect(page.getByText("Every arrow means “uses”.")).toHaveCount(seen.words ? 0 : 1);
  });
}

for (const { room, question, project, words, caption } of [
  {
    room: "when its boxes move closer together", question: "How do the campgrounds work?",
    project: {
      "routes/campgrounds.js": 'const campgrounds = require("../controllers/campgrounds");\nconst Model = require("../models/campground");\nmodule.exports = [campgrounds, Model];\n',
      "controllers/campgrounds.js": `const Model = require("../models/campground");\n${["index", "new", "show"].map((name) => `module.exports.${name}Page = (req, res) => res.render("campgrounds/${name}", { all: Model.all() });\n`).join("")}`,
      "models/campground.js": "module.exports.all = () => [];\n",
      ...Object.fromEntries(["index", "new", "show"].map((name) => [`views/campgrounds/${name}.ejs`, `<h1>${name}</h1>\n`])),
    },
    words: ["links to", "links to", "links to", "uses", "uses", "uses"], caption: [],
  },
  {
    room: "when it says its most common word once", question: "How do the customers work?",
    project: {
      "app/CustomerController.js": `${["Repository", "CreateRequest", "UpdateRequest", ""].map((name, i) => `const part${i} = require("./Customer${name}");\n`).join("")}module.exports.create = (req, res) => res.render("customer", { part0 });\n`,
      ...Object.fromEntries(["Repository", "CreateRequest", "UpdateRequest"].map((name) => [`app/Customer${name}.js`, 'const all = require("./Customer");\nmodule.exports = all;\n'])),
      "app/Customer.js": "module.exports = [];\n",
      "views/customer.ejs": "<h1>New</h1>\n",
    },
    words: ["links to"], caption: ["An arrow without a word means “uses”."],
  },
]) {
  test(`a diagram whose arrows don't all say the same fits ${room}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await pickFolder(page, info.outputPath("project"), project);
    await expectCity(page);
    await ask(page, question);
    const drawing = page.locator("figure.diagram svg");
    await expect(drawing).toBeVisible();
    const seen = await drawing.evaluate((svg: SVGSVGElement) => ({
      boxes: svg.querySelectorAll("g.node").length,
      letters: (parseFloat(getComputedStyle(svg.querySelector("g.node text")!).fontSize) * svg.getBoundingClientRect().width) / svg.viewBox.baseVal.width,
      outOfSight: svg.parentElement!.scrollWidth - svg.parentElement!.clientWidth,
      words: [...svg.querySelectorAll(".edgeLabel text")].map((text) => text.textContent).filter(Boolean).sort(),
    }));
    expect(seen.boxes).toBe(6);
    expect(seen.outOfSight, "part of the drawing that's out of sight").toBeLessThanOrEqual(0);
    expect(seen.letters, "height of the letters in pixels").toBeGreaterThanOrEqual(10.9);
    expect(seen.words).toEqual(words);
    await expect(page.locator("figure.diagram figcaption")).toHaveText(caption);
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 412, height: 839 } });

  test("an answer shows the city just as big when a file was open before", async ({ page }, info) => {
    // Big enough for the size to matter, with the files of the answer far apart.
    const project: Record<string, string> = {
      "web/BreadOrderForm.js": 'import { checkOrder } from "../api/checkOrder.js";\n\nexport function openForm() {\n  checkOrder();\n}\n\nexport function closeForm() {}\n',
      "api/checkOrder.js": 'import { bakeOrder } from "../bakery/bakeOrder.js";\n\nexport function checkOrder() {\n  bakeOrder();\n}\n',
      "bakery/bakeOrder.js": "export function bakeOrder() {}\n",
    };
    for (let i = 0; i < 160; i++) project[`${["web", "api", "bakery", "docs", "tools"][i % 5]}/part${i}.js`] = "export const a = 1;\n".repeat(20 + (i % 30) * 10);
    const question = "How does an order get from the form to the bakery?";
    // How far apart the buildings of the answer are on the screen, in pixels.
    const spread = () => page.locator(".sign-stop:not(.gone)").evaluateAll((signs) => {
      const posts = signs.map((s) => {
        const style = (s as HTMLElement).style, at = /translate\((-?[\d.]+)px, (-?[\d.]+)px/.exec(style.transform)!;
        return { x: Number(at[1]) + (parseFloat(style.getPropertyValue("--post")) || 0), y: Number(at[2]) };
      });
      return Math.max(0, ...posts.flatMap((a) => posts.map((b) => Math.round(Math.hypot(a.x - b.x, a.y - b.y)))));
    });

    await pickFolder(page, info.outputPath("bakery"), project);
    await expectCity(page);
    await searchBox(page).fill("BreadOrderForm.js");
    await page.getByRole("option", { name: /BreadOrderForm\.js/ }).first().click();
    await expect(page.locator(".sign-floor:not(.gone)").first()).toBeVisible(); // the building is open
    await ask(page, question);
    await expect(panel(page, question)).toContainText("BreadOrderForm.js");
    await expect.poll(spread, { message: "pixels between the buildings of the answer" }).toBeGreaterThan(150);
  });
});

// Like a laptop's browser at 200%. The answer covers half of the picture, so its files are seen from three times as far
// away as the whole city was. That's not zoomed out: only a visitor who does that sees plain blocks instead of buildings.
test("in a low window, the buildings of an answer keep their height, and you can point at them", async ({ page }, info) => {
  await page.setViewportSize({ width: 640, height: 512 });
  const project: Record<string, string> = {};
  const folders = ["web", "api", "bakery", "docs", "tools", "shop"];
  for (const folder of folders) project[`${folder}/${folder}Order.js`] = `export function ${folder}Order() {}\n${"// flour, water, salt\n".repeat(900)}`;
  for (let i = 0; i < 100; i++) project[`${folders[i % 6]}/part${i}.js`] = "export const a = 1;\n".repeat(20 + (i % 30) * 10);
  await pickFolder(page, info.outputPath("bakery"), project);
  await expectCity(page);
  await page.waitForTimeout(500); // the view of the whole city is measured first
  await ask(page, "How does an order work?");
  await expect(panel(page, "How does an order work?")).toContainText("webOrder.js");
  /** Everything the pointer finds on its way down from a stop's sign, through the building under it. */
  const under = async () => {
    const post = await page.locator(".sign-stop:not(.gone)").first().evaluate((sign) => {
      const style = getComputedStyle(sign), box = sign.getBoundingClientRect();
      return { x: box.left + box.width / 2 + (parseFloat(style.getPropertyValue("--post")) || 0), end: box.bottom + 10 + (parseFloat(style.getPropertyValue("--up")) || 0) };
    });
    const found = new Set<string>();
    for (let below = 2; below <= 34; below += 4) {
      await page.mouse.move(post.x, post.end + below);
      await page.waitForTimeout(60);
      for (const name of await page.locator(".tooltip strong").allTextContents()) found.add(name);
    }
    return [...found];
  };
  await expect.poll(under, { message: "what the pointer finds at a stop" }).toContainEqual(expect.stringMatching(/Order\.js$/));
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 240);
  await expect.poll(async () => (await under()).map((name) => (name.endsWith("/") ? "folder" : "file")).filter((kind, i, all) => all.indexOf(kind) === i), { message: "what the pointer finds after zooming out" }).toEqual(["folder"]);
});

for (const [size, width, height] of [["a small phone", 320, 568], ["a phone on its side", 863, 360], ["a laptop", 1366, 768]] as const) {
  test(`every stop's sign stays in sight above the tour's card, however long the caption is, on ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const captions = ["It starts here.", "The cart keeps what a visitor wants to buy, adds up the prices, and tells the page to draw itself again. ", "This caption is as long as they get. ".repeat(12)];
    const stops = ["src/index.js", "src/cart/cart.js", "src/checkout/pay.js"].map((path, i) => ({ path, title: `Stop number ${i}`, caption: captions[i] }));
    await openCity(page, `/corner/shop#tour=${await pack({ question: "Where is the cart?", text: "In the cart.", stops, diagram: null, by: "ai" })}`);
    await page.getByRole("button", { name: "Start the tour" }).click();
    const card = page.getByRole("region", { name: "Guided tour" });
    for (let i = 0; i < stops.length; i++) {
      if (i) await card.getByRole("button", { name: "Next stop" }).click();
      await expectStopInSight(page, `${i + 1}. Stop number ${i}`);
    }
  });
}

test("on a phone on its side, the sign of a tall building on a tour isn't cut off", async ({ page }, info) => {
  await page.setViewportSize({ width: 863, height: 360 });
  const files: Record<string, string> = { "town/tower.ts": "export const floor = 1;\n".repeat(2500) };
  for (let i = 0; i < 40; i++) files[`town/street${i % 4}/house${i}.ts`] = "export const door = 1;\n".repeat(20 + i * 9);
  await pickFolder(page, info.outputPath("town"), files);
  await expectCity(page);
  await ask(page, "Where is the tower?");
  await page.getByRole("button", { name: "Start the tour" }).click();
  await expectStopInSight(page, "1. tower.ts");
});

/** Waits until the camera has landed at this stop of a tour. Then its sign and building have to show above the tour's card. */
async function expectStopInSight(page: Page, name: string): Promise<void> {
  const sign = page.locator(".sign-building:not(.gone)").getByRole("button", { name });
  let before = NaN;
  const top = async () => Math.round((await sign.boundingBox())?.y ?? -1);
  await expect.poll(async () => before === (before = await top()), { message: `the camera has landed at ${name}`, intervals: [500] }).toBe(true);
  const [city, box, card] = await Promise.all([page.locator("canvas"), sign, page.getByRole("region", { name: "Guided tour" })].map((what) => what.boundingBox()));
  expect(box!.y, `the sign "${name}" isn't cut off at the top`).toBeGreaterThanOrEqual(city!.y);
  expect(card!.y - (box!.y + box!.height), `the building of "${name}" shows between its sign and the card`).toBeGreaterThan(25);
}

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

test("a page of a website says which pages link to it, and what uses a file", async ({ page }, info) => {
  const site = (body: string) => `<link rel="stylesheet" href="style.css">\n<a href="index.html">Home</a> <a href="about.html">About</a>\n${body}\n`;
  await pickFolder(page, info.outputPath("bakery"), { "index.html": site("<h1>Bread</h1>"), "about.html": site("<h1>About us</h1>"), "contact.html": site("<h1>Contact</h1>"), "style.css": "h1 { color: brown; }\n" });
  await expectCity(page);
  const open = async (name: string) => {
    await searchBox(page).fill(name);
    await page.getByRole("option", { name: new RegExp(name.replace(".", "\\.")) }).first().click();
    return panel(page, name);
  };
  const about = await open("about.html");
  await expect(about).toContainText("2 other files link to it.");
  await expect(about.getByRole("heading", { level: 3 })).toHaveText(["Uses 1", "Links to 1", "Linked from 2"]);
  const style = await open("style.css");
  await expect(style).toContainText("3 other files use it.");
  await expect(style.getByRole("heading", { level: 3 })).toHaveText(["Used by 3"]);
});

test("a page shows which file of the server answers it", async ({ page }, info) => {
  await pickFolder(page, info.outputPath("market"), {
    "server/app.js": 'const express = require("express");\nconst app = express();\napp.use("/api/orders", require("./orders"));\napp.listen(4000);\n',
    "server/orders.js": 'const router = require("express").Router();\nrouter.get("/:id", (req, res) => res.json({}));\nmodule.exports = router;\n',
    "site/basket.js": "export const load = (id) => fetch(`/api/orders/${id}`).then((answer) => answer.json());\n",
  });
  await expectCity(page);
  await searchBox(page).fill("basket.js");
  await page.getByRole("option", { name: /basket\.js/ }).first().click();
  const basket = panel(page, "basket.js");
  await expect(basket.getByRole("heading", { level: 3, name: "Asks the server at" })).toBeVisible();
  await basket.getByRole("button", { name: /orders\.js/ }).click();
  const orders = panel(page, "orders.js");
  await expect(orders).toContainText("1 other file uses it, and 1 asks it for something.");
  await expect(orders.getByRole("heading", { level: 3, name: "Asked by" })).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByText("1 import, 1 request")).toBeVisible();
});

test("a folder opens from search by its own name", async ({ page }) => {
  await openCity(page);
  await searchBox(page).fill("checkout");
  const first = page.getByRole("option").first();
  await expect(first).toContainText("checkout/");
  await expect(first).toContainText(/\d+ files? in src/);
  await page.keyboard.press("Enter");
  await expect(panel(page, "Checkout")).toBeVisible();
  await expect(page).toHaveURL("/corner/shop?folder=src/checkout");
});

test.describe("without a connection to GitHub", () => {
  test.use({ expected: /ERR_INTERNET_DISCONNECTED/ });
  test("when the connection drops, the code window can try again", async ({ page }) => {
    await openCity(page, "/corner/shop?file=src/checkout/pay.js");
    const file = panel(page, "pay.js");
    await expect(file).toBeVisible();
    const github = "https://raw.githubusercontent.com/**";
    await page.route(github, (route) => route.abort("internetdisconnected"));
    await file.getByRole("button", { name: "Show code" }).click();
    const code = page.getByRole("dialog", { name: "Code of src/checkout/pay.js" });
    await expect(code.getByRole("alert")).toContainText("GitHub didn't send this file.");
    const again = code.getByRole("button", { name: "Try again" });
    await Promise.all([page.waitForEvent("requestfailed"), again.click()]);
    await expect(again, "still no connection, and the keyboard is where it was").toBeFocused();
    await page.unroute(github);
    await page.keyboard.press("Enter");
    await expect(code).toContainText("new Stripe().charge(card);");
    await expect(code.getByRole("alert")).toBeHidden();
  });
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

for (const [name, width, height] of [["a phone", 412, 839], ["a small phone", 320, 568], ["a phone on its side", 740, 360], ["a tablet", 820, 1180], ["a laptop", 1366, 768]] as const) {
  test(`on ${name}, a note covers nothing you need`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/corner/shop?file=src/pages/orders/history/gone-since-last-summer.js");
    await expectCity(page);
    const note = page.getByRole("status").filter({ hasText: "gone-since" });
    const around = { note, search: searchBox(page), tour: page.getByRole("button", { name: "Take a first tour" }), guide: page.getByRole("button", { name: "What is each file for?" }), out: page.getByRole("button", { name: "Zoom out" }), help: page.getByText("How to read the city").first() };
    await expect(note).toBeVisible();
    const boxes = Object.fromEntries(await Promise.all(Object.entries(around).map(async ([what, at]) => [what, (await at.boundingBox())!] as const)));
    for (const [what, box] of Object.entries(boxes)) {
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, `${what} is on the screen: ${JSON.stringify(box)}`).toBe(true);
      const { x, y, width: w, height: h } = boxes.note;
      if (what !== "note") expect(box.x + box.width <= x || x + w <= box.x || box.y + box.height <= y || y + h <= box.y, `the note is clear of: ${what}`).toBe(true);
    }
    // In the list it's part of the page.
    await page.getByRole("button", { name: "List", exact: true }).click();
    const [above, title] = [(await note.boundingBox())!, (await page.getByRole("heading", { name: "corner/shop" }).last().boundingBox())!];
    expect(above.y + above.height, "the note stands above the title of the list").toBeLessThanOrEqual(title.y);
    await page.getByRole("button", { name: "City", exact: true }).click();
    // What you look for comes over the note, and the buttons work while it's there.
    await searchBox(page).fill("cart");
    await page.getByRole("option", { name: /cart\.js/ }).first().click();
    await expect(panel(page, "cart.js")).toBeVisible();
    // A tour needs the whole city, so the note waits until it's over.
    await ask(page, "Where is the cart?");
    await page.getByRole("button", { name: "Start the tour" }).click();
    await expect(page.getByRole("region", { name: "Guided tour" })).toBeVisible();
    await expect(note).toBeHidden();
    while (await page.getByRole("button", { name: "Next stop" }).isVisible()) await page.getByRole("button", { name: "Next stop" }).click();
    await page.getByRole("button", { name: "Finish" }).click();
    await expect(note).toBeVisible();
  });
}

for (const [name, width, height] of [["a phone", 412, 839], ["a phone on its side", 863, 360], ["a laptop", 1366, 768]] as const) {
  test(`on ${name}, a note about the version doesn't cover the building you came for`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // A commit that isn't on a branch, like in a link that was shared before the latest changes.
    await page.goto(`/corner/shop?ref=${"1".repeat(40)}&file=src/checkout/pay.js`);
    await expectCity(page);
    const note = page.getByRole("status").filter({ hasText: "one exact version" });
    await expect(note).toBeVisible();
    // Its sign, and the tags of its floors.
    const signs = page.locator(".sign:not(.gone)").filter({ hasText: /^(pay\.js|(pay|charge|refund))/ });
    const highest = async () => Math.min(...(await signs.evaluateAll((all) => all.map((sign) => sign.getBoundingClientRect().top))));
    const { y, height: high } = (await note.boundingBox())!;
    await expect.poll(highest, { message: "everything stands below the note" }).toBeGreaterThanOrEqual(y + high);
    await expect.poll(highest).toBeLessThan(height);
    // Without the note the city uses that room again.
    const before = await highest();
    await note.getByRole("button", { name: "OK" }).click();
    await expect.poll(highest, { message: "the building moves up" }).toBeLessThan(before - 10);
  });
}

/** The controls that lie under something else, so that nobody can click them. The insides of the panel scroll, so only its close button counts. */
const buried = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".top-bar :is(a, button, input), .legend-title, .camera-buttons button, .city-start button, .tour-bar button, .notice button, .panel > header button")].flatMap((control) => {
  const { x, y, width, height } = control.getBoundingClientRect();
  if (!width || !height) return []; // not shown at this size
  const spots = [[0.5, 0.5], [0.03, 0.5], [0.97, 0.5]].map(([across, down]) => document.elementFromPoint(x + width * across, y + height * down));
  return spots.every((top) => top && (control.contains(top) || top.contains(control))) ? [] : [control.getAttribute("aria-label") || control.textContent];
}));

for (const [name, width, height] of [["a big screen", 1920, 1080], ["a laptop", 1366, 768], ["a small laptop", 1024, 768], ["a narrow window", 900, 700], ["a phone on its side", 863, 360], ["a page zoomed in to 200%", 683, 384], ["a phone", 412, 839]] as const) {
  test(`on ${name}, no button lies under something else`, async ({ page }) => {
    await openCity(page);
    await page.setViewportSize({ width, height }); // after opening, as when you zoom in or make the window smaller
    await expect.poll(() => buried(page), { message: "with the whole city" }).toEqual([]);
    await searchBox(page).fill("pay.js");
    await page.getByRole("option", { name: /pay\.js.*src\/checkout/ }).click();
    await expect(panel(page, "pay.js")).toBeVisible();
    await expect.poll(() => buried(page), { message: "with a file open" }).toEqual([]);
    await ask(page, "Where is the cart?");
    await expect(page.getByRole("button", { name: "Start the tour" })).toBeVisible();
    await expect.poll(() => buried(page), { message: "with an answer open" }).toEqual([]);
    await page.getByRole("button", { name: "Start the tour" }).click();
    await expect(page.getByRole("region", { name: "Guided tour" })).toBeVisible();
    await expect.poll(() => buried(page), { message: "during a tour" }).toEqual([]);
  });
}

for (const [name, width, height] of [["a phone", 412, 839], ["a phone on its side", 863, 360], ["a laptop", 1366, 768]] as const) {
  test(`on ${name}, the sea fades into the sky when you zoom out, without an edge`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await pickFolder(page, info.outputPath("big"), Object.fromEntries(Array.from({ length: 240 }, (_, i) => [`${["api", "web", "docs", "mail"][i % 4]}/f${i}.ts`, "export const a = 1;\n".repeat(10 + (i % 30) * 6)])));
    await expectCity(page);
    for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Zoom out" }).click();
    // Down both sides of the picture, where only water and sky are: the biggest step in colour from one row to the next.
    const box = (await page.locator("canvas").boundingBox())!;
    const step = async () => {
      const png = (await page.screenshot({ clip: { x: 0, y: box.y + 2, width, height: Math.round(box.height * 0.4) } })).toString("base64");
      return page.evaluate(async (data) => {
        const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/png" }));
        const pen = new OffscreenCanvas(picture.width, picture.height).getContext("2d")!;
        pen.drawImage(picture, 0, 0);
        let most = 0;
        for (const x of [3, picture.width - 4]) {
          const { data: dots } = pen.getImageData(x, 0, 1, picture.height);
          for (let i = 4; i < dots.length; i++) if (i % 4 !== 3) most = Math.max(most, Math.abs(dots[i] - dots[i - 4]));
        }
        return most;
      }, png);
    };
    await expect.poll(step, { message: "the biggest step in colour" }).toBeLessThan(8);
    await page.waitForTimeout(600); // the camera has come to rest
    expect(await step(), "the biggest step in colour at rest").toBeLessThan(8);
  });
}

for (const [name, width, height] of [["a phone", 412, 839], ["a phone on its side", 863, 360], ["a laptop", 1366, 768]] as const) {
  test(`on ${name}, the sign of a folder is never cut off`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const folders = ["api", "web/components", "documents", "tests", "app/screens", "shop", "mail/templates", "maps"];
    await pickFolder(page, info.outputPath("big"), Object.fromEntries(Array.from({ length: 240 }, (_, i) => [`${folders[i % 8]}/f${i}.ts`, "export const a = 1;\n".repeat(10 + (i % 30) * 6)])));
    await expectCity(page);
    let seen = 0;
    /** The folder signs of which a part lies outside the picture, or under something else. */
    const cut = async () => {
      const { all, bad } = await page.evaluate(() => {
        const picture = document.querySelector("canvas")!.getBoundingClientRect();
        const over = [...document.querySelectorAll(".panel, .legend, .tour-bar, .camera-buttons, .city-start button")].map((it) => it.getBoundingClientRect()).filter((box) => box.width);
        const signs = [...document.querySelectorAll(".sign-district:not(.gone) button")].map((it) => ({ name: it.textContent, box: it.getBoundingClientRect() }));
        const bad = signs.filter(({ box }) => box.left < picture.left || box.right > picture.right || box.top < picture.top || box.bottom > picture.bottom || over.some((o) => box.left < o.right - 1 && box.right > o.left + 1 && box.top < o.bottom - 1 && box.bottom > o.top + 1));
        return { all: signs.length, bad: bad.map(({ name }) => name) };
      });
      seen += all;
      return bad;
    };
    await expect.poll(cut, { message: "with the whole city" }).toEqual([]);
    expect(seen, "signs in the first view").toBeGreaterThan(0);
    // From close by, the camera looks past many other folders.
    for (const file of ["f36.ts", "f81.ts", "f126.ts", "f179.ts", "f231.ts"]) {
      await searchBox(page).fill(file);
      await page.getByRole("option", { name: file }).first().click();
      await expect(panel(page, file)).toBeVisible();
      await page.waitForTimeout(500); // the camera is there
      await expect.poll(cut, { message: `beside ${file}` }).toEqual([]);
    }
    await ask(page, "Where are f36, f81 and f126?");
    await page.getByRole("button", { name: "Start the tour" }).click();
    await expect(page.getByRole("region", { name: "Guided tour" })).toBeVisible();
    await page.waitForTimeout(500);
    await expect.poll(cut, { message: "on a tour" }).toEqual([]);
  });
}

for (const [name, width, height] of [["a phone", 412, 839], ["a laptop", 1366, 768]] as const) {
  test(`on ${name}, the sign of a stop is never cut off while you look around`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await pickFolder(page, info.outputPath("big"), Object.fromEntries(Array.from({ length: 160 }, (_, i) => [`${["api", "web", "docs", "mail"][i % 4]}/${i % 27 ? "f" : "baker-"}${i}.ts`, "export const a = 1;\n".repeat(10 + (i % 30) * 6)])));
    await expectCity(page);
    await ask(page, "Where is the baker?");
    await expect(page.locator(".sign-stop:not(.gone)").nth(3)).toBeVisible();
    const look = () => page.evaluate(() => {
      const picture = document.querySelector("canvas")!.getBoundingClientRect();
      const over = [...document.querySelectorAll(".panel, .tour-bar, .camera-buttons")].map((it) => it.getBoundingClientRect()).filter((box) => box.width);
      return [...document.querySelectorAll(".sign-stop:not(.gone) button")].map((it) => {
        const box = it.getBoundingClientRect();
        const cut = box.left < picture.left - 0.5 || box.right > picture.right + 0.5 || box.top < picture.top - 0.5 || over.some((o) => box.left < o.right - 1 && box.right > o.left + 1 && box.top < o.bottom - 1 && box.bottom > o.top + 1);
        return { name: it.textContent, cut };
      });
    });
    /** Drags the city by hand, a little at a time, and gives the signs that were cut off somewhere on the way. */
    const drag = async (way: 1 | -1) => {
      const x = width * 0.3, from = height * (way > 0 ? 0.2 : 0.45), cut = new Set<string>();
      let seen = 0;
      await page.waitForTimeout(500); // the camera is there
      await page.mouse.move(x, from);
      await page.mouse.down();
      for (let i = 0; i < 24; i++) {
        await page.mouse.move(x, from + way * i * height * 0.012);
        await page.waitForTimeout(30);
        for (const sign of await look()) {
          seen++;
          if (sign.cut) cut.add(sign.name!);
        }
      }
      await page.mouse.up();
      expect(seen).toBeGreaterThan(20);
      return [...cut];
    };
    expect(await drag(-1), "past the top edge").toEqual([]);
    await page.getByRole("button", { name: "Start the tour" }).click();
    await expect(page.getByRole("region", { name: "Guided tour" })).toBeVisible();
    await page.mouse.move(width * 0.3, height * 0.4);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 300);
    expect(await drag(1), "behind the card of the tour").toEqual([]);
  });
}

test("with a file open, the camera buttons turn around its building and zoom in on it", async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const files: Record<string, string> = {};
  for (let i = 0; i < 240; i++) files[`${["api", "web", "docs", "tests", "app", "shop", "mail", "maps"][i % 8]}/f${i}.ts`] = "export const a = 1;\n".repeat(10 + (i % 30) * 6);
  await pickFolder(page, info.outputPath("town"), files);
  await expectCity(page);
  const name = "f125.ts"; // in a corner of the town
  await searchBox(page).fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).click();
  const edge = (await panel(page, name).boundingBox())!.x;
  const sign = page.locator(".sign-building:not(.gone)").getByRole("button", { name });
  /** Where the sign is, from 0 at the left of the city to 1 at the panel. Only once the city has been drawn again: before that, it's still in its old place. */
  const place = async () => {
    await page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); });
    const box = (await sign.count()) ? await sign.boundingBox() : null;
    return box ? (box.x + box.width / 2) / edge : NaN;
  };
  await expect.poll(place, { message: `${name} is open` }).toBeCloseTo(0.5, 1);
  await page.getByRole("button", { name: "Zoom in" }).click();
  expect(await place(), `${name} from closer by`).toBeCloseTo(0.5, 1);
  await page.getByRole("button", { name: "Zoom out" }).click();
  for (let turn = 1; turn <= 4; turn++) {
    await page.getByRole("button", { name: "Turn left" }).click();
    expect(await place(), `${name} after ${turn} turns`).toBeCloseTo(0.5, 1);
  }
});

/** A tower with many floors, because that's the hardest one to fit on a low screen, and a door.ts in every corner of the town. */
const TOWN: Record<string, string> = { "town/tower.ts": Array.from({ length: 20 }, (_, i) => `export function floor${i}() {\n${"  work();\n".repeat(30)}}\n`).join("") };
for (let i = 0; i < 48; i++) TOWN[`${["town", "docs", "web", "api", "shop", "mail"][i % 6]}/${i < 6 ? "door" : `f${i}`}.ts`] = "export const a = 1;\n".repeat(20 + i * 5);

test("the function you searched for stays marked, and its code opens at the right place", async ({ page }, info) => {
  await pickFolder(page, info.outputPath("town"), TOWN);
  await expectCity(page);
  await searchBox(page).fill("floor12");
  await page.getByRole("option", { name: /^floor12/ }).click();
  const tower = panel(page, "tower.ts"), lit = page.locator(".floor[data-on]"), tag = page.locator(".sign-floor[data-on]");
  await expect(lit).toContainText("floor12");
  // Over the city and to the panel, like anyone's mouse.
  const { x, y } = (await tower.boundingBox())!;
  for (const [toX, toY] of [[x / 3, y + 300], [x - 60, y + 200], [x + 80, y + 40]]) await page.mouse.move(toX, toY, { steps: 5 });
  await expect(lit).toContainText("floor12");
  await expect(tag).toContainText("floor12");
  // Another floor lights up while the mouse is on it.
  await tower.getByRole("button", { name: /^floor3/ }).hover();
  await expect(lit).toContainText("floor3");
  await tower.getByRole("heading", { name: "tower.ts" }).hover();
  await expect(lit).toContainText("floor12");

  await tower.getByRole("button", { name: "Show code" }).click();
  const code = page.getByRole("dialog", { name: "Code of town/tower.ts" });
  await expect(code.getByText("export function floor12()")).toBeInViewport();
  await expect(code.locator(".marked")).toHaveCount(32);
  await page.keyboard.press("Escape");

  // Back in the folder, the file you came from stays marked too. And a file that you just open starts at the top.
  await tower.getByRole("button", { name: "Open its folder" }).click();
  await page.mouse.move(x / 2, y + 250, { steps: 5 });
  await page.mouse.move(x + 80, y + 40, { steps: 5 });
  await expect(lit).toContainText("tower.ts");
  await lit.getByRole("button").click();
  await tower.getByRole("button", { name: "Show code" }).click();
  await expect(code.getByText("export function floor0()")).toBeInViewport();
  await expect(code.locator(".marked")).toHaveCount(0);
});

test("looking inside at a stop marks the function that the stop is about, and its code opens there", async ({ page }, info) => {
  await pickFolder(page, info.outputPath("town"), TOWN);
  await expectCity(page);
  await ask(page, "What does floor12 do?");
  await page.getByRole("button", { name: "Start the tour" }).click();
  const card = page.getByRole("region", { name: "Guided tour" });
  await expect(card).toContainText("Look at floor12 on line 385.");
  await card.getByRole("button", { name: "Look inside" }).click();
  await expect(page.locator(".floor[data-on]")).toContainText("floor12");
  await panel(page, "tower.ts").getByRole("button", { name: "Show code" }).click();
  const code = page.getByRole("dialog", { name: "Code of town/tower.ts" });
  await expect(code.getByText("export function floor12()")).toBeInViewport();
  await expect(code.locator(".marked")).toHaveCount(32);
});

test("a phone turned on its side fits the view again, but leaves a view chosen by hand alone", async ({ page }, info) => {
  const upright = { width: 412, height: 839 }, sideways = { width: 863, height: 360 };
  /** Where the signs are on the screen, in tens of pixels. */
  const signs = () => page.evaluate(() => [...document.querySelectorAll(".sign:not(.gone) button")].map((sign) => {
    const { x, y } = sign.getBoundingClientRect();
    return `${sign.textContent} ${Math.round(x / 10)},${Math.round(y / 10)}`;
  }).sort());
  const settled = async () => {
    let before = "";
    await expect.poll(async () => before === (before = (await signs()).join()), { message: "the camera stands still", intervals: [700] }).toBe(true);
    return before;
  };
  const open = async () => {
    await searchBox(page).fill("tower.ts");
    await page.getByRole("option", { name: /^tower\.ts/ }).click();
  };
  await page.setViewportSize(upright);
  await pickFolder(page, info.outputPath("town"), TOWN);
  await expectCity(page);
  await settled();
  await page.setViewportSize(sideways);
  const city = await settled();
  await page.getByRole("button", { name: "Show the whole city" }).click();
  expect(city, "the same as when you ask for the whole city now").toBe(await settled());

  await page.setViewportSize(upright);
  await open();
  await settled();
  await page.setViewportSize(sideways);
  const file = await settled();
  await open();
  expect(file, "the same as when you open the file now").toBe(await settled());

  // How high the sign stands on the screen says how close the camera is.
  const height = async () => {
    await settled();
    return (await page.locator(".sign-building:not(.gone)").getByRole("button", { name: "tower.ts" }).boundingBox())!.y;
  };
  const fitted = await height();
  await page.getByRole("button", { name: "Zoom out" }).click();
  const chosen = await height();
  expect(Math.abs(chosen - fitted)).toBeGreaterThan(15);
  await page.setViewportSize({ ...sideways, width: sideways.width + 20 });
  expect(Math.abs(await height() - chosen), "the visitor's own view stays").toBeLessThan(5);
});

test("on a phone on its side, the signs keep clear of the edge and the camera buttons", async ({ page }, info) => {
  await page.setViewportSize({ width: 863, height: 360 });
  await pickFolder(page, info.outputPath("town"), TOWN);
  await expectCity(page);
  await searchBox(page).fill("tower.ts");
  await page.getByRole("option", { name: /^tower\.ts/ }).click();
  const sign = page.locator(".sign-building:not(.gone)").getByRole("button", { name: "tower.ts" });
  const top = (await page.locator("canvas").boundingBox())!.y;
  await expect.poll(async () => (await sign.boundingBox())?.y ?? 0, { message: "the sign of the open file isn't cut off" }).toBeGreaterThanOrEqual(top);

  await ask(page, "Where is the door?");
  await expect(page.getByRole("button", { name: "Start the tour" })).toBeVisible();
  const stops = page.locator(".sign-stop:not(.gone) button");
  await expect(stops.first()).toBeVisible();
  const edge = (await page.locator(".camera-buttons").boundingBox())!.x;
  await expect.poll(() => stops.evaluateAll((all) => Math.max(...all.map((stop) => stop.getBoundingClientRect().right))), { message: "no stop's sign lies under the camera buttons" }).toBeLessThanOrEqual(edge);
});

test("stops that stand close together all show their number", async ({ page }, info) => {
  // Six small neighbours, and other streets around them.
  const files: Record<string, string> = {}, doors = ["red", "blue", "green", "white", "black", "grey"];
  for (let i = 0; i < 40; i++) files[doors[i] ? `street/door-${doors[i]}.ts` : `street${i % 5}/f${i}.ts`] = "export const a = 1;\n".repeat(doors[i] ? 12 : 40 + i * 6);
  await page.setViewportSize({ width: 412, height: 839 });
  await pickFolder(page, info.outputPath("town"), files);
  await expectCity(page);
  await ask(page, "Where is the door?");
  await expect(page.getByRole("button", { name: "Start the tour" })).toBeVisible();
  const numbers = () => page.locator(".sign-stop:not(.gone) button").evaluateAll((signs) => signs.map((sign) => sign.textContent!.slice(0, 1)).sort().join(""));
  for (const [width, height] of [[412, 839], [863, 360], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(numbers, `on a screen of ${width}x${height}`).toBe("123456");
    // None of them covers another one.
    const boxes = await page.locator(".sign-stop:not(.gone) button").evaluateAll((signs) => signs.map((sign) => sign.getBoundingClientRect().toJSON() as DOMRect));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top).toBe(false)));
  }
});

test("during a tour, no folder's sign hangs in front of the stop", async ({ page }, info) => {
  await page.setViewportSize({ width: 863, height: 360 }); // a phone on its side, where the signs are closest together
  // Many short streets, so there's always a sign of another one close by.
  const files: Record<string, string> = {};
  for (let i = 0; i < 60; i++) files[`street${i >> 1}/${i % 10 ? `f${i}` : "door"}.ts`] = "export const a = 1;\n".repeat(12);
  await pickFolder(page, info.outputPath("town"), files);
  await expectCity(page);
  await ask(page, "Where is the door?");
  await page.getByRole("button", { name: "Start the tour" }).click();
  for (let stop = 1; ; stop++) {
    const own = page.locator(".sign-building:not(.gone)").getByRole("button", { name: new RegExp(`^${stop}\\. `) });
    await expect(own).toBeVisible();
    await page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); }); // the city is drawn at this stop
    const box = (await own.boundingBox())!;
    // The building stands right below its sign.
    const inFront = await page.locator(".sign-district:not(.gone) button").evaluateAll((signs, { x, top }) => signs.filter((sign) => {
      const { left, right, y, bottom } = sign.getBoundingClientRect();
      return left < x + 8 && right > x - 8 && y < top + 24 && bottom > top;
    }).map((sign) => sign.textContent), { x: box.x + box.width / 2, top: box.y + box.height + 4 });
    expect(inFront, `in front of stop ${stop}`).toEqual([]);
    if (await page.getByRole("button", { name: "Finish" }).isVisible()) break;
    await page.getByRole("button", { name: "Next stop" }).click();
  }
});

for (const [name, width, height] of [["a phone on its side", 863, 360], ["a page zoomed in to 200%", 683, 384]] as const) {
  test(`on ${name}, the share window shows the link without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openCity(page);
    await page.getByRole("button", { name: "Share" }).click();
    const share = page.getByRole("dialog", { name: "Share this city" });
    await expect(share.locator(".share-picture")).toBeVisible();
    await expect(share.getByRole("button", { name: "Copy link", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(share.getByRole("button", { name: "Copy link to this version" })).toBeInViewport({ ratio: 1 });
  });
}

test("during a tour in the list, every row can be scrolled clear of the tour's card", async ({ page }) => {
  await openCity(page);
  await page.getByRole("button", { name: "List", exact: true }).click();
  await ask(page, "Where is the cart?");
  await page.getByRole("button", { name: "Start the tour" }).click();
  const top = (await page.getByRole("region", { name: "Guided tour" }).boundingBox())!.y;
  /** How far down the page the last text of the list ends, or the row that has the focus. */
  const bottom = (what: "end" | "focus") => page.locator(".list-page").evaluate((list, what) => {
    if (what === "end") list.scrollTop = list.scrollHeight;
    return (what === "end" ? [...list.querySelectorAll("li, p, tr")].filter((row) => row.getClientRects().length).at(-1)! : document.activeElement!).getBoundingClientRect().bottom;
  }, what);
  expect(await bottom("end")).toBeLessThanOrEqual(top);
  await page.locator(".list-page").evaluate((list) => {
    list.scrollTop = 0;
    // The first row that lies below the screen: with the Tab key, the browser scrolls it into view.
    [...list.querySelectorAll<HTMLElement>("button, a")].find((row) => row.getBoundingClientRect().top > window.innerHeight)!.focus();
  });
  expect(await bottom("focus"), "a row you reach with the keyboard").toBeLessThanOrEqual(top);
});

test("in a narrow window, no floor's tag lies under the camera buttons", async ({ page }, info) => {
  await page.setViewportSize({ width: 900, height: 768 });
  await pickFolder(page, info.outputPath("town"), TOWN);
  await expectCity(page);
  await searchBox(page).fill("tower.ts");
  await page.getByRole("option", { name: /^tower\.ts/ }).click();
  await page.getByRole("button", { name: "Open its folder" }).click();
  const tags = page.locator(".sign-floor:not(.gone) button");
  await expect(tags.first()).toBeVisible();
  const buttons = (await page.locator(".camera-buttons").boundingBox())!;
  await expect.poll(() => tags.evaluateAll((all, { x, y }) => all.filter((tag) => {
    const { right, bottom } = tag.getBoundingClientRect();
    return right > x && bottom > y;
  }).map((tag) => tag.textContent), buttons)).toEqual([]);
});

test("night stays after a reload and on the start page, until the visitor chooses day", async ({ page }) => {
  const time = () => page.evaluate(() => document.documentElement.dataset.theme);
  await openCity(page);
  expect(await time()).toBe("day");
  // A question makes it night by itself. That's for the answer only.
  await ask(page, "Where is the cart?");
  await expect.poll(time).toBe("night");
  await page.reload();
  await expectCity(page);
  expect(await time()).toBe("day");

  await page.getByRole("button", { name: "Night" }).click();
  await page.reload({ waitUntil: "commit" });
  await page.waitForFunction(() => document.body); // before the city is there, so nothing flashes
  expect(await time()).toBe("night");
  await expect(page.getByRole("button", { name: "Day" })).toBeVisible();
  await page.getByRole("link", { name: "RepoPolis start page" }).click();
  await expect(page.getByRole("heading", { name: "See any codebase as a city" })).toBeVisible();
  expect(await time()).toBe("night");

  await page.goto("/corner/shop");
  await page.getByRole("button", { name: "Day" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Night" })).toBeVisible();
  expect(await time()).toBe("day");
});

test("an error on the start page doesn't move what you're about to click", async ({ page }) => {
  for (const [width, height] of [[1366, 768], [1920, 1080], [412, 839], [320, 568], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const places = () => Promise.all([page.getByLabel("GitHub link"), page.getByRole("button", { name: "Build the city" }), page.getByRole("button", { name: "pallets/flask" }), page.getByRole("button", { name: "Pick a folder" })].map((what) => what.evaluate((e) => { const { x, y, width, height } = e.getBoundingClientRect(); return [x, y + window.scrollY, width, height]; })));
    const before = await places();
    for (const [typed, says] of [["", "Paste a GitHub link first"], ["gitlab.com/corner/shop", "Use a link like github.com/owner/repo"]]) {
      await page.getByLabel("GitHub link").fill(typed);
      await page.getByRole("button", { name: "Build the city" }).click();
      const error = page.locator("#start-error");
      await expect(error).toContainText(says);
      expect(await places(), `"${says}" at ${width}x${height}`).toEqual(before);
      const [text, next] = [(await error.boundingBox())!, (await page.getByText("Or try").boundingBox())!];
      expect(text.y + text.height, `"${says}" stays clear of the line below it at ${width}x${height}`).toBeLessThanOrEqual(next.y);
    }
  }
  // The two errors stand under what they're about.
  const [card, error] = await Promise.all([page.locator(".start-form").boundingBox(), page.locator("#start-error").boundingBox()]);
  expect(error!.y + error!.height).toBeLessThanOrEqual(card!.y + card!.height + 16);
});

test("a file's panel and its folder say what each file is for", async ({ page }) => {
  await openCity(page, "/corner/shop?file=src/cart/cart.js");
  await expect(panel(page, "cart.js")).toContainText("What it does: add to cart and empty cart.");
  await panel(page, "cart.js").getByRole("button", { name: "Open its folder" }).click();
  const floors = page.getByRole("complementary").getByRole("listitem");
  await expect(floors.filter({ hasText: /^shop\.js/ })).toContainText("What it does: open shop.");
  await expect(floors.filter({ hasText: /^index\.js/ })).toContainText("Where the program starts. It leads to shop.js.");
});

test("one click shows what every file is for, and a word finds the right one", async ({ page }) => {
  await openCity(page);
  await page.getByRole("button", { name: "What is each file for?" }).click();
  const guide = page.getByRole("region", { name: "What each file is for" });
  await expect(guide).toBeInViewport();
  const files = guide.getByRole("listitem");
  await expect(files).toHaveCount(Object.keys(SHOP).length);
  await expect(files.filter({ hasText: "package.json" })).toContainText("Lists the outside packages this project needs");
  await expect(files.filter({ hasText: "logo.png" })).toContainText("A picture, shown by README.md.");

  const filter = guide.getByRole("searchbox", { name: "Find a file by its name or its purpose" });
  await filter.fill("PAY works");
  await expect(files).toHaveCount(1);
  await expect(files).toContainText("Checks that pay.js works.");
  await filter.fill("zorblax");
  await expect(guide).toContainText('No file has "zorblax" in its name or purpose.');
  await filter.fill("add to cart");
  await files.getByRole("button", { name: /cart\.js/ }).click();
  await expect(panel(page, "cart.js")).toBeVisible();
});

test("Back goes from the list to the city, and a reload stays in the list", async ({ page }) => {
  await openCity(page);
  await page.getByRole("button", { name: "What is each file for?" }).click();
  const guide = page.getByRole("region", { name: "What each file is for" });
  await expect(guide).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/corner/shop");
  await expectCity(page);
  await expect(guide).toBeHidden();
  await expect(page.getByRole("main"), "the keyboard goes on from the city").toBeFocused();

  // What you open from the list closes first.
  await page.goForward();
  await guide.getByRole("button", { name: /^cart\.js|\/cart\.js/ }).click();
  await expect(panel(page, "cart.js")).toBeVisible();
  await page.goBack();
  await expect(panel(page, "cart.js")).toBeHidden();
  await expect(guide).toBeVisible();
  await page.reload();
  await expect(guide).toBeVisible();

  // Going to and fro with the button doesn't pile up steps to go back through.
  for (const name of ["City", "List", "City", "List", "City"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.history.state?.list === true), "the browser's step is in place").toBe(name === "List");
  }
  await expectCity(page);
  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});

test("the list, day and night, and the share window work", async ({ page }) => {
  await openCity(page);
  await page.getByRole("button", { name: "Night" }).click();
  await page.getByRole("button", { name: "Day" }).click();
  await page.getByRole("button", { name: "List" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "corner/shop" })).toBeVisible();
  await expect(page.locator(".stats")).toContainText("1 is an image or other media");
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

test("the numbers above the list leave no hole, at any width, also beside an open file", async ({ page }) => {
  await openCity(page, "/corner/shop");
  await page.getByRole("button", { name: "List", exact: true }).click();
  /** How many numbers stand in the first row, at the widths where the last row isn't full. */
  const holes = async () => {
    const found: string[] = [];
    for (let width = 320; width <= 1400; width += 60) {
      await page.setViewportSize({ width, height: 700 });
      const { row, empty } = await page.locator(".stats").evaluate((box) => {
        const cells = [...box.children].map((cell) => cell.getBoundingClientRect());
        return { row: cells.filter((cell) => Math.abs(cell.top - cells[0].top) < 1).length, empty: box.getBoundingClientRect().right - cells[cells.length - 1].right };
      });
      if (empty > 2) found.push(`${width}px: ${row} in a row`);
    }
    return found;
  };
  expect(await holes()).toEqual([]);
  await page.getByRole("button", { name: "src/cart/cart.js" }).first().click();
  await expect(panel(page, "cart.js")).toBeVisible();
  expect(await holes(), "beside an open file").toEqual([]);
});

test.describe("the picture in the share window", () => {
  test.use({ expected: /status of 429/ });

  test("says when it's still being drawn, and when it can't be made", async ({ page }) => {
    let answer = () => {};
    const wait = new Promise<void>((done) => (answer = done));
    let refuse = false;
    await page.route("**/picture/**", async (route) => {
      if (refuse) return route.fulfill({ status: 429, body: "Not available" });
      await wait;
      await route.continue();
    });
    await openCity(page);
    const share = page.getByRole("dialog", { name: "Share this city" });
    const box = share.locator(".share-picture");
    await page.getByRole("button", { name: "Share" }).click();
    await expect(box.getByRole("status")).toContainText("Drawing a picture of the city");
    const before = await box.boundingBox();
    answer();
    await expect.poll(() => box.getByRole("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
    await expect(box.getByRole("status")).toBeHidden();
    expect(await box.boundingBox(), "nothing jumps when the picture arrives").toEqual(before);

    refuse = true;
    await page.reload();
    await expectCity(page);
    await page.getByRole("button", { name: "Share" }).click();
    await expect(box.getByRole("status")).toContainText("The picture isn't available right now.");
    await expect(box.getByRole("img")).toBeHidden(); // no broken picture
    await expect(share.getByRole("button", { name: "Copy link", exact: true })).toBeEnabled();
  });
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

test.describe("a project that is too big", () => {
  test.use({ expected: /status of 422/ });

  test("is refused, with a way on instead of a second try", async ({ page }) => {
    await page.goto("/corner/giant");
    await expect(page.getByRole("status")).toContainText("This repo is too big for RepoPolis right now.");
    await expect(page.getByRole("button", { name: "Try again" })).toBeHidden();
    await page.getByRole("link", { name: "Pick another project" }).click();
    await expect(page.getByLabel("GitHub link")).toBeVisible();
  });
});

for (const [device, width, height] of [["a phone", 412, 839], ["a laptop", 1366, 768]] as const) {
  test(`on ${device}, a very long question leaves room for its answer`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await pickFolder(page, info.outputPath("shop"), { "src/cart.ts": "export const cart = [];\n", "src/pay.ts": 'import { cart } from "./cart.ts";\nexport const pay = () => cart;\n' });
    await expectCity(page);
    const long = `I am new here and my teacher wants to know how the cart works, ${"and what happens after that, ".repeat(7)}so show me the cart.`;
    await ask(page, long);
    const answer = panel(page, long), title = answer.getByRole("heading", { level: 2 });
    await expect(title).toBeFocused();
    const share = async () => (await answer.locator(".panel-body").boundingBox())!.height / (await answer.boundingBox())!.height;
    expect(await share(), "how much of the panel is for the answer").toBeGreaterThan(0.6);
    // The rest of the question is one click away.
    const hidden = () => title.evaluate((h) => h.scrollHeight - h.clientHeight);
    expect(await hidden()).toBeGreaterThan(10);
    await answer.getByRole("button", { name: "Show the whole question" }).click();
    await expect.poll(hidden).toBeLessThan(2);
    await answer.getByRole("button", { name: "Show less" }).click();
    await expect.poll(hidden).toBeGreaterThan(10);
    // The next question starts afresh, and a short one needs no button.
    await answer.getByRole("button", { name: "Show the whole question" }).click();
    await ask(page, "How does the cart work?");
    await expect(panel(page, "How does the cart work?")).toBeVisible();
    await expect(page.getByRole("button", { name: /Show the whole question|Show less/ })).toHaveCount(0);
  });
}

test("the title of a panel stands beside its cross, at every size", async ({ page }) => {
  await openCity(page);
  await page.getByRole("button", { name: "Take a first tour" }).click();
  const middles = () => page.locator(".panel-head").evaluate((bar) => {
    const words = document.createRange();
    words.selectNodeContents(bar.querySelector("h2")!);
    return [words, bar.querySelector(".icon-button svg")!].map((it) => it.getBoundingClientRect()).map((box) => (box.top + box.bottom) / 2);
  });
  for (const [width, height] of [[1280, 800], [412, 839], [800, 390]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => { const [title, cross] = await middles(); return Math.abs(title - cross); }, { message: `${width} × ${height}` }).toBeLessThan(3);
  }
});

test("zoomed in to 200%, the buttons of a tour stay on one line, inside the card", async ({ page }) => {
  await page.setViewportSize({ width: 683, height: 384 }); // what's left of a laptop's 1366 × 768
  await openCity(page);
  await page.getByRole("button", { name: "Take a first tour" }).click();
  await page.getByRole("button", { name: "Start the tour" }).click();
  const buttons = page.locator(".tour-buttons");
  await expect(buttons).toBeVisible();
  expect(await buttons.evaluate((row) => row.scrollWidth - row.clientWidth)).toBe(0);
  expect((await buttons.boundingBox())!.height).toBeLessThan(50);
});

test("a project with a long name still fits on a small phone, in the list too", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const name of ["PythonDataScienceHandbookWithNotebooks", "a".repeat(60)]) {
    await pickFolder(page, info.outputPath(name), { "index.js": "export const one = 1;\n" });
    await page.getByRole("button", { name: "List", exact: true }).click();
    await expect(page.locator(".results h2")).toHaveText(name);
    expect(await page.locator(".list-page").evaluate((e) => e.scrollWidth - e.clientWidth), "the list has nothing beside it").toBe(0);
    await page.getByRole("button", { name: "City", exact: true }).click(); // the next project opens in the city again
  }
});

test("a project of notebooks says what each one is about, with its whole name", async ({ page }, info) => {
  const notebook = (title: string) => JSON.stringify({ cells: [{ cell_type: "markdown", source: [`# ${title}\n`] }] });
  await pickFolder(page, info.outputPath("book"), {
    "notebooks/03.08-Aggregation-and-Grouping.ipynb": notebook("Aggregation and Grouping"),
    "notebooks/05.06-Linear-Regression.ipynb": notebook("In Depth: Linear Regression"),
  });
  await expectCity(page);
  await expect(page.locator(".legend-languages")).toContainText("Notebooks");
  await page.getByRole("button", { name: "What is each file for?" }).click();
  const row = page.locator(".file-guide li").filter({ hasText: "Grouping" });
  await expect(row.getByRole("button")).toHaveText("03.08-Aggregation-and-Grouping.ipynb");
  await expect(row).toContainText('A notebook, with text and code: "Aggregation and Grouping".');
});

test("in high contrast you still see what a colour means, and what is chosen", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  const colour = (part: Locator) => part.evaluate((e) => getComputedStyle(e).backgroundColor);
  await openCity(page);
  // The key: every language has a colour of its own, and one kind of roads is on.
  const squares = await page.locator(".legend-languages .swatch").evaluateAll((all) => all.map((e) => getComputedStyle(e).backgroundColor));
  expect(squares.length).toBeGreaterThan(1);
  expect(new Set(squares).size, "different colours in the key").toBe(squares.length);
  const kinds = page.locator(".layers label");
  expect(await colour(kinds.filter({ hasText: "Between folders" }))).not.toBe(await colour(kinds.filter({ hasText: "Every road" })));
  // The search: the arrow keys show where you are.
  await searchBox(page).fill("pay");
  await page.keyboard.press("ArrowDown");
  const line = (e: Element) => getComputedStyle(e).outlineStyle;
  expect(await page.locator('.hits li[aria-selected="true"]').evaluate(line)).toBe("solid");
  expect(await page.locator('.hits li[aria-selected="false"]').first().evaluate(line)).toBe("none");
  await page.keyboard.press("Escape");
  // A tour: how far you are.
  await page.getByRole("button", { name: "Take a first tour" }).click();
  await page.getByRole("button", { name: "Start the tour" }).click();
  expect(await colour(page.locator(".tour-progress .done").first())).not.toBe(await colour(page.locator(".tour-progress span:not(.done)").first()));
  // The list: the bars are there.
  await page.getByRole("button", { name: "List", exact: true }).click();
  expect(await colour(page.locator(".building").first())).not.toBe(await colour(page.locator(".district").first()));
});

test("in a link to GitHub you can put this site in the place of github.com", async ({ page }) => {
  for (const [link, city, title] of [
    ["/corner/shop/blob/main/src/cart/cart.js#L3", "/corner/shop?ref=main&file=src/cart/cart.js", "cart.js"],
    ["/corner/shop/tree/main/src/checkout", "/corner/shop?ref=main&folder=src/checkout", "Checkout"],
    ["/corner/shop/issues/12", "/corner/shop", ""],
  ]) {
    await page.goto(link);
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search, { message: `where ${link} goes` }).toBe(city);
    await expect(page.getByRole("heading", { level: 1, name: "corner/shop" })).toBeVisible();
    if (title) await expect(panel(page, title)).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /isn't in this city|exact version/ })).toBeHidden();
  }
});

test.describe("things that aren't there", () => {
  test.use({ expected: /status of 404/ });

  test("a repo that doesn't exist, and a page that doesn't", async ({ page }) => {
    await page.goto("/nobody/nothing");
    await expect(page.getByRole("status")).toContainText("Couldn't find nobody/nothing.");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await page.goto("/no/such/page");
    await expect(page.getByRole("heading", { name: "No such street" })).toBeVisible();
    await expect(page).toHaveTitle("No such street | RepoPolis");
  });

  test("on a small phone, the sign shows the whole name of a repo it can't find", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const name = "nobody/ThePythonDataScienceHandbookForEverybody";
    await page.goto(`/${name}`);
    const sign = page.getByRole("status");
    await expect(sign).toContainText(`Couldn't find ${name}.`);
    await expect(sign.getByRole("heading")).toHaveText(name);
    const { left, right } = await sign.evaluate((e) => e.getBoundingClientRect().toJSON());
    expect(left, "the sign's left edge").toBeGreaterThanOrEqual(0);
    expect(right, "the sign's right edge").toBeLessThanOrEqual(320);
  });
});

test("the first view of a very small project shows its whole sign", async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await pickFolder(page, info.outputPath("tiny"), { "README.md": "# Tiny\n\nOne file.\n" });
  await expectCity(page);
  const sign = page.locator(".sign-district", { hasText: "Town hall" });
  await expect(sign).not.toHaveClass(/gone/);
  // How much room there is between the top of the picture and the top of the sign.
  await expect.poll(async () => (await sign.boundingBox())!.y - (await page.locator(".scene").boundingBox())!.y).toBeGreaterThan(0);
});

/** The code for the 3D view is by far the biggest script. */
const isSceneCode = (script: Buffer) => script.length > 500_000;

test("the code for the 3D view comes while the map is still being made", async ({ page }) => {
  let sendMap = () => {};
  const mapMayCome = new Promise<void>((resolve) => (sendMap = resolve));
  await page.route("**/api/analyze", async (route) => {
    await mapMayCome;
    await route.continue();
  });
  const sceneCode = page.waitForResponse(async (r) => r.url().endsWith(".js") && isSceneCode(await r.body()));
  await page.goto("/corner/shop");
  await expect(page.getByText("Downloading the code")).toBeVisible();
  await sceneCode;
  sendMap();
  await expectCity(page);
});

test("while the 3D view is on its way, the page says so", async ({ page }) => {
  let sendScene = () => {};
  const sceneMayCome = new Promise<void>((resolve) => (sendScene = resolve));
  await page.route("**/*.js", async (route) => {
    if (isSceneCode(await (await route.fetch()).body())) await sceneMayCome;
    await route.continue();
  });
  await page.goto("/corner/shop");
  // The rest of the page works already.
  await expect(page.getByRole("button", { name: "List" })).toBeVisible();
  const sign = page.getByRole("status").filter({ hasText: "Drawing the city" });
  await expect(sign).toBeVisible();
  sendScene();
  await expectCity(page);
  await expect(sign).toHaveCount(0);
});

for (const [name, width, height, limit] of [["a phone", 412, 839, 8], ["a laptop", 1366, 768, 4]] as const) {
  test(`on ${name}, a road right in front of the camera doesn't hide the city`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await pickFolder(page, info.outputPath("big"), Object.fromEntries(Array.from({ length: 240 }, (_, i) => [`${["api", "web", "shop", "mail"][i % 4]}/f${i}.ts`, "export const a = 1;\n".repeat(10 + (i % 30) * 6)])));
    await expectCity(page);
    await ask(page, "What do f184.ts and f133.ts do?");
    await page.getByRole("button", { name: "Start the tour" }).click();
    await page.mouse.move(Math.min(width, 962) / 2, height * 0.4);
    /** How much of the picture has the colour of the route, in percent. The signs of the stops have it too. */
    const orange = async () => {
      const box = (await page.locator("canvas").boundingBox())!;
      const card = (await page.getByRole("region", { name: "Guided tour" }).boundingBox())!;
      const png = (await page.screenshot({ clip: { x: 0, y: box.y, width: Math.min(width, 900), height: card.y - box.y } })).toString("base64");
      return page.evaluate(async (data) => {
        const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/png" }));
        const pen = new OffscreenCanvas(picture.width, picture.height).getContext("2d")!;
        pen.drawImage(picture, 0, 0);
        const { data: dots } = pen.getImageData(0, 0, picture.width, picture.height);
        let found = 0;
        for (let i = 0; i < dots.length; i += 4) if (dots[i] > 215 && dots[i + 1] > 140 && dots[i + 1] < 215 && dots[i + 2] < 100) found++;
        return Math.round((found * 400) / dots.length);
      }, png);
    };
    const seen: number[] = [];
    for (let step = 0; step < 6; step++) {
      await page.waitForTimeout(250);
      seen.push(await orange());
      await page.mouse.wheel(0, -120);
    }
    expect(Math.max(...seen), `percent of the picture in the colour of the route, at every step closer: ${seen.join(", ")}`).toBeLessThan(limit);
  });
}
