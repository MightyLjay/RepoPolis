// The security headers, as a browser sees them. Every other test here also fails when a header blocks
// something the page needs, because the browser reports that as an error in the page.
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "./browser.ts";

for (const address of ["/", "/corner/shop", "/folder", "/no/such/page", "/api/ai", "/badge/corner/shop.svg", "/demo-map.json"]) {
  test(`${address} carries the security headers`, async ({ request }) => {
    const headers = (await request.get(address)).headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).not.toContain("'unsafe-eval'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
}

test("a badge may load and run nothing", async ({ request }) => {
  expect((await request.get("/badge/corner/shop.svg")).headers()["content-security-policy"]).toBe("default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
});

test.describe("another site", () => {
  test.use({ expected: /frame-ancestors/ });

  test("can't show RepoPolis inside its own page", async ({ page, baseURL }) => {
    // A real second site. Chrome doesn't let a made-up page open something on this computer at all.
    const other = createServer((_, res) => void res.setHeader("content-type", "text/html").end(`<h1>Other site</h1><iframe src="${baseURL}/"></iframe>`)).listen(0);
    try {
      await once(other, "listening");
      const address = `http://localhost:${(other.address() as AddressInfo).port}/`;
      await page.route(address, (route) => route.continue());
      const refused = page.waitForEvent("console", { predicate: (m) => /frame-ancestors/.test(m.text()), timeout: 10_000 });
      await page.goto(address);
      await refused;
      await expect(page.frameLocator("iframe").getByText("See any codebase as a city")).toBeHidden();
    } finally {
      other.close();
    }
  });
});

test.describe("a script from another site", () => {
  test.use({ expected: /Content Security Policy/ });

  test("is refused, and so is sending something there", async ({ page }) => {
    await page.goto("/folder");
    const result = await page.evaluate(async () => {
      const script = document.createElement("script");
      script.src = "https://other.example/bad.js";
      const loaded = new Promise((done) => { script.onload = () => done("loaded"); script.onerror = () => done("refused"); });
      document.head.append(script);
      const sent = await fetch("https://other.example/collect").then(() => "sent", () => "refused");
      return { script: await loaded, sent };
    });
    expect(result).toEqual({ script: "refused", sent: "refused" });
  });
});

test("every browser gets an icon for its tab, and a phone one for its home screen", async ({ page, request }) => {
  // Older browsers and search engines ask for this address, whatever the page says.
  const old = await request.get("/favicon.ico");
  expect(old.status()).toBe(200);
  expect(old.headers()["content-type"]).toContain("image/");

  for (const address of ["/", "/corner/shop"]) {
    await page.goto(address);
    const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((links) => links.map((link) => [link.getAttribute("rel"), link.getAttribute("sizes"), link.getAttribute("href")]));
    expect(icons.map(([rel, sizes]) => `${rel} ${sizes}`).sort()).toEqual(["apple-touch-icon 180x180", "icon 48x48", "icon any"]);
    // And each of them is a picture that a browser can draw.
    const widths = await page.evaluate((addresses) => Promise.all(addresses.map(async (src) => { const image = new Image(); image.src = src; await image.decode(); return image.naturalWidth; })), icons.map(([, , href]) => href!));
    expect(widths.every((width) => width > 0)).toBe(true);
  }
});
