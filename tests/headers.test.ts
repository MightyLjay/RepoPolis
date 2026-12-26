// The rules the site sends to the browser with every page. Whether the pages still work under them is
// checked in a real browser, in tests/e2e.
import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../next.config.ts";
import { BADGE_POLICY, securityHeaders } from "../lib/headers.ts";
import { rawFileUrl } from "../lib/source.ts";

/** "a 'self' b; c d" → { a: ["'self'", "b"], c: ["d"] } */
function policy(dev = false): Record<string, string[]> {
  const text = securityHeaders(dev).find((h) => h.key === "Content-Security-Policy")!.value;
  return Object.fromEntries(text.split(";").map((part) => part.trim().split(/\s+/)).map(([name, ...sources]) => [name, sources]));
}
const valueOf = (key: string) => securityHeaders().find((h) => h.key === key)?.value;

test("every page and every answer carries the security headers", async () => {
  const rules = await nextConfig.headers!();
  assert.deepEqual(rules[0], { source: "/:path*", headers: securityHeaders() });
  // The last rule for a header wins. A badge is a drawing, so it may load and run nothing at all.
  assert.deepEqual(rules.slice(1), [{ source: "/badge/:path*", headers: [{ key: "Content-Security-Policy", value: BADGE_POLICY }] }]);
  assert.equal(BADGE_POLICY, "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
  assert.equal(nextConfig.poweredByHeader, false);
});

test("no other site can show RepoPolis inside its own pages", () => {
  assert.deepEqual(policy()["frame-ancestors"], ["'none'"]);
  assert.equal(valueOf("X-Frame-Options"), "DENY"); // the same, for old browsers
});

test("scripts come from this site only, and text can't be run as code", () => {
  assert.deepEqual(policy()["script-src"], ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'"]);
  assert.deepEqual(policy()["worker-src"], ["'self'"]);
  assert.deepEqual(policy()["object-src"], ["'none'"]);
  // React's development version needs it. Visitors never get that version.
  assert.ok(policy(true)["script-src"].includes("'unsafe-eval'"));
});

test("the page may reach this site and GitHub's files, and nothing else", () => {
  const files = new URL(rawFileUrl({ source: "github", owner: "corner", name: "shop", ref: "main" }, "logo.png")).origin;
  assert.deepEqual(policy()["connect-src"], ["'self'", files]);
  assert.deepEqual(policy()["img-src"], ["'self'", "data:", "blob:", files]);
  assert.deepEqual(policy()["default-src"], ["'self'"]);
});

test("a file is what we say it is, and the page can't ask for the camera, microphone or location", () => {
  assert.equal(valueOf("X-Content-Type-Options"), "nosniff");
  assert.equal(valueOf("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.match(valueOf("Permissions-Policy")!, /camera=\(\).*microphone=\(\).*geolocation=\(\)/);
});
