import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { GET as openTour } from "../app/api/tour/route.ts";
import { POST as ask } from "../app/api/ask/route.ts";
import { badge } from "../lib/badge.ts";
import { planCity } from "../lib/city/layout.ts";
import { drawCity } from "../lib/city/postcard.ts";
import { answerBySearch } from "../lib/local-answer.ts";
import { save, supabaseHeaders } from "../lib/server/cache.ts";
import { mapKey } from "../lib/server/maps.ts";
import { badgeMarkdown, openSharedTour, pack, tourLink, unpack } from "../lib/share.ts";
import type { Answer } from "../lib/tour.ts";
import type { RepoMap } from "../lib/types.ts";
import { mapOf } from "./helpers.ts";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
async function shopMap(commit = COMMIT): Promise<RepoMap> {
  const map = await mapOf({
    "src/index.ts": `import { signIn } from "./session";\nexport function main() {}`,
    "src/session.ts": "export function signIn(name: string) {}\nexport function signOut() {}",
    "README.md": "# Shop",
    "logo.png": "",
  });
  return { ...map, repo: { source: "github", owner: "corner", name: "shop", ref: "main", commit, url: "https://github.com/corner/shop" } };
}

// --- A tour inside the link ---

test("a tour survives being packed into a link, also with accents and emoji", async () => {
  const map = await shopMap();
  const answer: Answer = { ...answerBySearch(map, "How does signing in work?"), text: "Café ☕ <b>" };
  const link = await tourLink("https://atlas.example", map, answer);
  assert.match(link, new RegExp(`^https://atlas\\.example/corner/shop\\?ref=${COMMIT}#tour=[\\w-]+$`));
  const opened = await openSharedTour(map, "", new URL(link).hash);
  assert.deepEqual(opened?.answer, answer);
  assert.match(opened!.note, /part of the link/);
});

test("broken, foreign and oversized links don't open", async () => {
  const map = await shopMap();
  assert.equal(await openSharedTour(map, "", ""), null);
  assert.equal(await openSharedTour(map, "", "#readme"), null);
  const good = await pack(answerBySearch(map, "signing in"));
  for (const bad of [good.slice(0, -9), "AAAA", "x"]) assert.equal((await openSharedTour(map, "", `#tour=${bad}`))?.answer, null, bad);
  await assert.rejects(unpack(await pack({ question: "x".repeat(5_000_000), text: "", stops: [], diagram: null, by: "ai" })), /too much/);
  // Files that don't exist in this repo are dropped, so nothing is left of this one.
  const other = await pack({ question: "q", text: "", stops: [{ path: "/etc/passwd", title: "t", caption: "c" }], diagram: null, by: "ai" });
  assert.equal((await openSharedTour(map, "", `#tour=${other}`))?.answer, null);
});

test("a tour inside a link can't borrow the number of another saved answer", async () => {
  const map = await shopMap();
  // Made by hand, as someone could: our own links never hold a number.
  const json = JSON.stringify({ format: 1, ...answerBySearch(map, "signing in"), id: `1-${"a".repeat(24)}` });
  const bytes = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer();
  const opened = await openSharedTour(map, "", `#tour=${Buffer.from(bytes).toString("base64url")}`);
  assert.ok(opened?.answer);
  assert.equal(opened.answer.id, undefined, "Copy tour link would lead to the other answer");
});

// --- A tour our server saved, with a pretend Supabase and a pretend Gemini ---

const rows = new Map<string, string>();
let database: Server, gemini: Server;
let asked = 0;
const realFetch = globalThis.fetch;
const portOf = async (server: Server) => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return (server.address() as { port: number }).port;
};
before(async () => {
  database = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const url = new URL(req.url!, "http://x");
      // Like the real Supabase: a new secret key in the Authorization header is read as a JWT, and refused.
      if (url.pathname === "/rest/v1/rpc/clear_old_maps") return res.end("[]"); // there's always room here
      if (url.pathname !== "/rest/v1/results" || req.headers.apikey !== "sb_secret_pretend" || req.headers.authorization) return res.writeHead(401).end("{}");
      if (req.method === "POST") {
        const row = JSON.parse(body);
        rows.set(row.key, row.data);
        return res.writeHead(201).end();
      }
      const data = rows.get(url.searchParams.get("key")!.replace(/^eq\./, ""));
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data ? [{ data }] : []));
    });
  });
  gemini = createServer((req, res) => {
    req.resume().on("end", () => {
      asked++;
      const text = JSON.stringify({ text: "The front desk checks your name.", stops: [{ path: "src/session.ts", title: "The front desk", caption: "It checks your name." }], diagram: { boxes: [], arrows: [] } });
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] }));
    });
  });
  process.env.SUPABASE_URL = `http://127.0.0.1:${await portOf(database)}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_pretend";
  process.env.GOOGLE_GENERATIVE_AI_BASE_URL = `http://127.0.0.1:${await portOf(gemini)}/v1beta`;
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "pretend";
  // Nothing in these tests should reach GitHub.
  globalThis.fetch = (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://raw.githubusercontent.com/corner/shop/")) return Promise.resolve(new Response("export function signIn() {}"));
    if (url.startsWith("/api/tour")) return openTour(new Request(`http://localhost${url}`));
    if (!url.startsWith("http://127.0.0.1")) throw new Error(`Unexpected request to ${url}`);
    return realFetch(input, init);
  };
});
after(() => {
  globalThis.fetch = realFetch;
  for (const name of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_GENERATIVE_AI_BASE_URL", "GOOGLE_GENERATIVE_AI_API_KEY"]) delete process.env[name];
  database.close();
  gemini.close();
});

const askAbout = (repo: object, question: string) => ask(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify({ repo, input: { question } }) }));

test("a saved answer gets a short link, and is never asked twice", async () => {
  const map = await shopMap();
  const repo = { owner: "corner", name: "shop", commit: COMMIT };
  assert.ok(await save(mapKey({ owner: "corner", name: "shop", ref: "" }, COMMIT), map));

  const first = await (await askAbout(repo, "How does signing in work?")).json();
  assert.match(first.id, /^\d+-[0-9a-f]{24}$/, JSON.stringify(first));
  await askAbout(repo, "  How does   signing in work? ");
  assert.equal(asked, 1, "the same question must not cost a second AI request");

  const link = await tourLink("https://atlas.example", map, first);
  assert.equal(link, `https://atlas.example/corner/shop?ref=${COMMIT}&tour=${first.id}`);
  const opened = await openSharedTour(map, first.id, "");
  assert.equal(opened?.answer?.text, "The front desk checks your name.");
  // The question is whatever a visitor typed, and it can steer the answer. The link says so, as a long one does.
  assert.match(opened!.note, /question is in their own words/);
});

test("an old service_role key also goes in the Authorization header, a new secret key never does", () => {
  assert.deepEqual(supabaseHeaders("eyJhbGciOiJIUzI1NiJ9.e30.sig"), { apikey: "eyJhbGciOiJIUzI1NiJ9.e30.sig", Authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.e30.sig" });
  assert.deepEqual(supabaseHeaders("sb_secret_abc"), { apikey: "sb_secret_abc" });
});

test("a saved tour that's gone falls back to a long link, and odd numbers are refused", async () => {
  const map = await shopMap();
  const answer = { ...answerBySearch(map, "signing in"), id: `1-${"0".repeat(24)}` };
  assert.match(await tourLink("https://atlas.example", map, answer), /#tour=/);
  assert.equal((await openSharedTour(map, answer.id, ""))?.answer, null);
  for (const id of ["", "../map", "1-xyz", `1-${"0".repeat(24)}:x`]) {
    const res = await openTour(new Request(`http://localhost/api/tour?${new URLSearchParams({ owner: "corner", name: "shop", commit: COMMIT, id })}`));
    assert.equal(res.status, 404, id);
  }
});

// --- Badge and picture ---

test("the badge links to the city, and can't run anything", async () => {
  const map = await shopMap();
  assert.equal(badgeMarkdown("https://atlas.example", map.repo), "[![Explore this repo as a city](https://atlas.example/badge/corner/shop.svg)](https://atlas.example/corner/shop)");
  assert.ok(badge().startsWith("<svg") && !/script|href|onload/i.test(badge()));
});

test("the picture is the same every time and draws every building", async () => {
  const map = await shopMap();
  const picture = drawCity(planCity(map), 1200, 600);
  assert.equal(picture, drawCity(planCity(map), 1200, 600));
  assert.ok(!/NaN|undefined|Infinity/.test(picture));
  // The waves around the island may run off the paper. Everything else has to fit.
  const land = picture.replace(/<path[^>]* opacity="[^>]*>/g, "");
  const outside = [...land.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].filter(([, x, y]) => +x < 0 || +x > 1200 || +y < 0 || +y > 600);
  assert.deepEqual(outside.map((m) => m[0]), []);
});
