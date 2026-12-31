// What our server does between a visitor and GitHub: remember maps, survive a broken database, and stop
// anyone who asks for too much. GitHub and the database are pretended, so nothing here uses the internet.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { gunzipSync } from "node:zlib";
import { POST as analyze } from "../app/api/analyze/route.ts";
import { limited, MAPS } from "../lib/server/limit.ts";
import { getMap, mapKey, zippedMap } from "../lib/server/maps.ts";
import { cached, remember, save } from "../lib/server/cache.ts";
import { Problem } from "../lib/problem.ts";
import { archive } from "./archive.ts";

const MAIN = "1".repeat(40), DEV = "2".repeat(40), FORK = "f".repeat(40);
const rows = new Map<string, string>();
let downloads: string[] = [];
/** Downloads of repos called "slow…" wait until this is done, so the line of maps can be seen. */
let gate = Promise.resolve();
let slowOnes: string[] = [];
/** Megabytes sent of repos called "giant…", whose download never ends, and which repos were asked for their size. */
let sent = 0;
let sizesAsked: string[] = [];
/** Every time a download was asked for, also when it went wrong. */
let tries = 0;
let database: (method: string, key: string, body: string) => Response;
const working: typeof database = (method, key, body) => {
  if (method !== "POST") return Response.json(rows.has(key) ? [{ data: rows.get(key) }] : []);
  const row = JSON.parse(body);
  rows.set(row.key, row.data);
  return new Response(null, { status: 201 });
};

const realFetch = globalThis.fetch;
before(() => {
  process.env.SUPABASE_URL = "https://database.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "pretend";
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === "/rest/v1/rpc/clear_old_maps") return Response.json([]); // there's always room here
    if (url.hostname === "database.example") return database(init?.method ?? "GET", (url.searchParams.get("key") ?? "").replace(/^eq\./, ""), String(init?.body));
    const [, , repo, , commit] = url.pathname.split("/");
    if (url.hostname === "github.com") {
      if (repo.startsWith("private")) return new Response("Repository not found.", { status: 401 });
      if (repo === "empty.git") return new Response("0000"); // an empty repo has no branches
      return new Response(`0050${MAIN} HEAD symref-target:refs/heads/main\n003d${MAIN} refs/heads/main\n003d${DEV} refs/heads/Dev\n0000`);
    }
    if (url.hostname === "api.github.com") {
      sizesAsked.push(url.pathname);
      if (url.pathname.includes("silent")) return Response.json({ message: "API rate limit exceeded" }, { status: 403 });
      return Response.json({ C: 1_500_000_000, Assembly: 10_000_000 });
    }
    if (url.hostname === "codeload.github.com") {
      tries++;
      if (commit.startsWith("dead")) return new Response("Not Found", { status: 404 });
      // Every way a download can go wrong, by the repo's name.
      if (repo === "limited") return new Response("Too many requests", { status: 429 });
      if (repo === "broken") return new Response("Oops", { status: 500, statusText: "Internal detail" });
      if (repo === "garbled") return new Response("this isn't an archive");
      if (repo === "offline") throw new TypeError("fetch failed");
      if (repo === "crash") throw new Error("secret detail from inside the server");
      if (repo.startsWith("slow")) {
        slowOnes.push(repo);
        await gate;
      }
      downloads.push(commit);
      if (repo.startsWith("giant")) {
        const megabyte = new Uint8Array(1_000_000);
        return new Response(new ReadableStream({
          start: (to) => init!.signal!.addEventListener("abort", () => to.error(init!.signal!.reason)),
          async pull(to) {
            // Slow enough to be asked about, and fast after that, or this test would take a while.
            await new Promise((go) => setTimeout(go, commit === MAIN && !sizesAsked.length ? 50 : 0));
            sent++;
            if (!init!.signal!.aborted) to.enqueue(megabyte);
          },
        }));
      }
      // Nothing that can be read: a lockfile, a binary file, and a PDF that is only listed by name.
      if (repo === "blank") return new Response(new Uint8Array(archive({ "package-lock.json": "{}", "data.bin": Buffer.alloc(100), "guide.pdf": "%PDF" }, commit)));
      if (repo === "pictures") return new Response(new Uint8Array(archive({ "logo.png": "png", "photos/beach.jpg": "jpg" }, commit)));
      return new Response(new Uint8Array(archive({ "index.js": "import './shop.js'", "shop.js": `// ${commit}` }, commit)));
    }
    throw new Error(`Unexpected request to ${url}`);
  };
});
after(() => {
  globalThis.fetch = realFetch;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});
/** As if the server was just started: it knows nothing, and only the database is left. */
const restart = () => (globalThis as { repoPolisCache?: { values: Map<string, unknown> } }).repoPolisCache!.values.clear();
beforeEach(() => {
  restart();
  rows.clear();
  downloads = [];
  slowOnes = [];
  sent = 0;
  sizesAsked = [];
  tries = 0;
  database = working;
});

const repo = (ref = "", name = "shop") => ({ owner: "corner", name, ref });

test("downloads a commit once, also after the server was restarted", async () => {
  const map = await getMap(repo());
  assert.deepEqual([map.repo.ref, map.repo.commit, map.stats.files, map.stats.edges], ["main", MAIN, 2, 1]);
  await getMap(repo("main"));
  restart();
  assert.equal((await getMap(repo())).repo.ref, "main");
  await getMap({ owner: "Corner", name: "SHOP", ref: "main/some/folder" });
  assert.deepEqual(downloads, [MAIN]);
  assert.equal((await getMap(repo("Dev"))).repo.commit, DEV);
  await assert.rejects(getMap(repo("dev")), /no branch or tag called "dev"/);
});

test("says so when a commit may come from someone else's copy, and doesn't keep it", async () => {
  assert.equal((await getMap(repo(FORK))).repo.unsure, true);
  assert.equal((await getMap(repo(`${FORK}/index.js`))).repo.unsure, true);
  assert.deepEqual([...rows.keys()], []);
  assert.equal((await getMap(repo(MAIN))).repo.unsure, false);
  // A commit that was on a branch before stays trusted: a link to it can be old.
  await save(`official:corner/shop@${DEV}`, true);
  assert.equal((await getMap(repo(DEV))).repo.unsure, false);
});

test("a short commit number is downloaded once, whatever folder the link goes on to", async () => {
  await getMap(repo("abcdef1/src"));
  await getMap(repo("abcdef1/docs/guide"));
  await getMap(repo("abcdef1"));
  assert.deepEqual(downloads, ["abcdef1"]);
});

test("maps of short commit numbers count toward the few maps kept in memory", async () => {
  for (let i = 0; i < 30; i++) await getMap(repo(`abcde${String(i).padStart(2, "0")}`));
  const kept = [...(globalThis as { repoPolisCache?: { values: Map<string, unknown> } }).repoPolisCache!.values.keys()];
  assert.ok(kept.filter((key) => /^(map|branch):/.test(key)).length <= 24, `${kept.length} kept`);
});

test("made-up commit numbers can't push the maps out of memory", async () => {
  await getMap(repo("main"));
  // Anything from 7 to 39 letters and digits could be a short commit number, so the answer is remembered.
  for (let i = 0; i < 400; i++) await getMap(repo(`dead${i.toString(16).padStart(4, "0")}`)).catch(() => {});
  const memory = (globalThis as { repoPolisCache?: { values: Map<string, unknown> } }).repoPolisCache!.values;
  assert.ok(memory.has(mapKey(repo(), MAIN)), "the map that was asked for first is still there");
});

test("files read for the AI can't push the maps out of memory either", async () => {
  await getMap(repo("main"));
  for (let i = 0; i < 400; i++) remember(`file:corner/shop@${MAIN}:page${i}.js`, "text", 1);
  const memory = (globalThis as { repoPolisCache?: { values: Map<string, unknown> } }).repoPolisCache!.values;
  assert.ok(memory.has(mapKey(repo(), MAIN)));
});

test("never downloads a private repo, even when the server has a key that could", async () => {
  for (const ref of ["", "main", MAIN]) await assert.rejects(getMap(repo(ref, "private-shop")), /Couldn't find corner\/private-shop/);
  assert.deepEqual(downloads, []);
});

test("a project that is far too big is refused early, and the second time without a download", async () => {
  const tooBig = { message: "This repo is too big for RepoPolis right now.", status: 422 };
  await assert.rejects(getMap(repo("", "giant")), tooBig);
  assert.deepEqual(sizesAsked, ["/repos/corner/giant/languages"]);
  assert.ok(sent < 60, `stopped after ${sent} MB of the 150 that are allowed`);
  let asked = 0;
  for (const ref of ["", "main", MAIN]) await assert.rejects(getMap(repo(ref, "giant"), () => void asked++), tooBig);
  assert.deepEqual([downloads.length, asked], [1, 0], "trying again downloads nothing, and doesn't count as a new map");

  // GitHub only knows the size of the main branch. Another one can be small, so it's judged by its download.
  sizesAsked = [];
  await assert.rejects(getMap(repo("Dev", "giant")), tooBig);
  assert.deepEqual([sizesAsked, sent > 150], [[], true]);
});

test("a project that is too big is still refused when GitHub doesn't tell its size", async () => {
  await assert.rejects(getMap(repo("", "giant-silent")), { message: /too big/, status: 422 });
  assert.equal(sizesAsked.length, 1);
  assert.ok(sent > 150 && sent < 160, `${sent} MB`);
});

test("only a problem with the project itself is remembered, not a bad moment of GitHub", async () => {
  for (const name of ["broken", "garbled", "limited"]) {
    await assert.rejects(getMap(repo("", name)));
    await assert.rejects(getMap(repo("", name)));
  }
  assert.equal(tries, 6, "each of them was asked for both times");
  await getMap(repo());
  assert.deepEqual(sizesAsked, [], "and a project of a normal size isn't asked about");
});

test("a map that was made in a hurry is made again", async () => {
  await getMap(repo());
  assert.ok(rows.has(mapKey(repo(), MAIN)));
  const { buildRepoMap } = await import("../lib/analyze.ts");
  const { nodeParser } = await import("../lib/parser-node.ts");
  const files = [{ path: "a.js", content: "import './b.js'", bytes: 15 }, { path: "b.js", content: "", bytes: 0 }];
  const hurried = await buildRepoMap({ repo: { source: "local", name: "x", ref: "" }, files, skipped: 0 }, nodeParser, 0);
  assert.equal(hurried.stats.hurried, 2);
  const late = await buildRepoMap({ repo: { source: "local", name: "x", ref: "" }, files, skipped: 0 }, nodeParser, -60_000);
  assert.deepEqual([late.stats.hurried, late.stats.edges], [2, 0]);
  assert.match(late.stats.parserNote!, /no time left for 2 files/);
});

test("when there's too little time, a project's own code comes before its tests and documents", async () => {
  const { buildRepoMap } = await import("../lib/analyze.ts");
  const { nodeParser } = await import("../lib/parser-node.ts");
  const files = ["docs/api.js", "docs/index.html", "index.html", "src/main.js", "tests/main.test.js"].map((path) => ({ path, content: path.endsWith("js") ? `export function f() {} // ${path}` : `<p>${path}</p>`, bytes: 40 }));
  const turns: string[] = [];
  // The first file takes all the time there is.
  const slow = { ...nodeParser, read: async (language: string, content: string, quick?: boolean) => {
    turns.push(`${files.find((f) => f.content === content)!.path}${quick ? ", quickly" : ""}`);
    const refs = await nodeParser.read(language, content, quick);
    if (!quick) await new Promise((resume) => setTimeout(resume, 1100));
    return refs;
  } };
  const map = await buildRepoMap({ repo: { source: "local", name: "x", ref: "" }, files, skipped: 0 }, slow, 1000);
  assert.deepEqual(turns, ["src/main.js", "index.html, quickly", "docs/api.js, quickly", "tests/main.test.js, quickly", "docs/index.html, quickly"]);
  assert.deepEqual(map.files.map((f) => f.path), files.map((f) => f.path), "on the map they're in order again");
  assert.deepEqual(map.files.find((f) => f.path === "src/main.js")!.symbols?.map((s) => s.name), ["f"]);
});

test("a copy of a file isn't read again, and still gets its own roads", async () => {
  const { buildRepoMap } = await import("../lib/analyze.ts");
  const { nodeParser } = await import("../lib/parser-node.ts");
  const page = '<main id="intro"><a href="next.html">Next</a></main>';
  const files = [["docs/next.html", "<p>1</p>"], ["docs/start.html", page], ["old/next.html", "<p>2</p>"], ["old/start.html", page], ["old/start.md", page]].map(([path, content]) => ({ path, content, bytes: content.length }));
  const input = { repo: { source: "local" as const, name: "x", ref: "" }, files, skipped: 0 };
  const read: string[] = [];
  let wait = 0;
  const counting = { ...nodeParser, read: async (language: string, content: string, quick?: boolean) => {
    read.push(`${language} ${content === page ? "page" : content}${quick ? ", quickly" : ""}`);
    const refs = await nodeParser.read(language, content, quick);
    await new Promise((resume) => setTimeout(resume, wait));
    return refs;
  } };
  const map = await buildRepoMap(input, counting);
  assert.deepEqual(read.sort(), ["html <p>1</p>", "html <p>2</p>", "html page", "markdown page"], "the same text in another language is something else");
  assert.deepEqual(map.edges.map((e) => `${e.from} > ${e.to}`), ["docs/start.html > docs/next.html", "old/start.html > old/next.html", "old/start.md > old/next.html"]);
  for (const path of ["docs/start.html", "old/start.html"]) assert.deepEqual(map.files.find((f) => f.path === path)!.symbols?.map((s) => s.name), ["main#intro"]);

  // When the time is up, a copy of what was read in full doesn't have to be an estimate.
  wait = 600;
  const twins = [["a.js", 'import "./c.js"'], ["b.js", 'import "./c.js"'], ["c.js", "export const c = 1;"]].map(([path, content]) => ({ path, content, bytes: content.length }));
  const short = await buildRepoMap({ ...input, files: twins }, counting, 500);
  assert.deepEqual(short.files.map((f) => `${f.path} ${f.parsedBy}`), ["a.js tree-sitter", "b.js tree-sitter", "c.js regex"]);
  assert.equal(short.stats.hurried, 1);
});

test("works without its database, and doesn't keep asking for it", async () => {
  let hour = 1;
  for (const broken of [() => new Response("<html>Project paused</html>"), () => new Response("no", { status: 500 }), () => { throw new Error("timeout"); }]) {
    let tries = 0;
    database = () => (tries++, broken());
    const real = Date.now;
    const later = 3600_000 * hour++; // past the pause that follows a failed try
    Date.now = () => real() + later;
    try {
      restart();
      assert.equal((await getMap(repo())).stats.files, 2);
      assert.equal(tries, 1);
    } finally {
      Date.now = real;
    }
  }
});

test("a visitor who asks for too much has to wait, and others don't", () => {
  const from = (address: string) => new Request("http://x", { headers: { "x-forwarded-for": address } });
  const limits = { minute: 3, day: 5, dayForAll: 7 };
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  try {
    for (let i = 0; i < 3; i++) assert.equal(limited(from("1.1.1.1"), "test", limits), undefined);
    assert.match(limited(from("1.1.1.1, 9.9.9.9"), "test", limits)!, /Wait a minute/);
    assert.equal(limited(from("2.2.2.2"), "test", limits), undefined);
    now += 61_000;
    for (let i = 0; i < 2; i++) assert.equal(limited(from("1.1.1.1"), "test", limits), undefined);
    now += 61_000;
    assert.match(limited(from("1.1.1.1"), "test", limits)!, /Come back tomorrow/);
    assert.equal(limited(from("3.3.3.3"), "test", limits), undefined);
    assert.match(limited(from("4.4.4.4"), "test", limits)!, /free site has reached its limit/);
    now += 25 * 3600_000;
    assert.equal(limited(from("1.1.1.1"), "test", limits), undefined);
  } finally {
    Date.now = real;
  }
});

test("only new maps count for the limit, so a class behind one address can open the same city", async () => {
  const open = (url: string, address = "5.5.5.5") => analyze(new Request("http://x/api/analyze", { method: "POST", headers: { "x-forwarded-for": address }, body: JSON.stringify({ url }) }));
  for (let i = 0; i < 100; i++) assert.equal((await open("corner/class")).status, 200, `visit ${i}`);
  assert.equal(downloads.length, 1);

  const answers = [];
  for (let i = 0; i < 32; i++) {
    answers.push((await open(`corner/new${i}`)).status);
    await open("corner/class"); // used all the time, so newer cities don't push it out of memory
  }
  assert.deepEqual([answers.filter((s) => s === 200).length, answers.at(-1)], [29, 429], "the first map counted too");
  assert.equal((await open("corner/class")).status, 200, "a saved city still opens after that");
  const [refused, other] = await Promise.all([open("corner/popular"), open("corner/popular", "6.6.6.6")]);
  assert.deepEqual([refused.status, other.status], [429, 200], "someone else's limit isn't yours");
});

test("the AI routes say what's wrong when it isn't the AI, and only count what reaches it", async () => {
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "pretend"; // nothing here may reach it: the fake internet refuses
  try {
    const { POST: explain } = await import("../app/api/explain/route.ts");
    const ask = (path: string, commit = MAIN) => explain(new Request("http://x/api/explain", { method: "POST", headers: { "x-forwarded-for": "7.7.7.7" }, body: JSON.stringify({ repo: { owner: "corner", name: "shop", commit }, input: { path } }) }));
    const answers = [];
    for (let i = 0; i < 20; i++) answers.push(await ask("nope.js"));
    assert.deepEqual([...new Set(answers.map((r) => r.status))], [422], "never \"too many\": the AI was never asked");
    assert.match((await answers[0].json()).error, /no code in this file/);

    // Making a map costs the same whichever page asks for it.
    const statuses = [];
    for (let i = 0; i < 31; i++) statuses.push((await ask("nope.js", i.toString(16).padStart(40, "a"))).status);
    assert.deepEqual([statuses.filter((s) => s === 422).length, statuses.at(-1)], [29, 429], "the first map counted too");

    // A map that can't be made says why, here too.
    const limited_ = await explain(new Request("http://x/api/explain", { method: "POST", headers: { "x-forwarded-for": "7.7.7.8" }, body: JSON.stringify({ repo: { owner: "corner", name: "limited", commit: MAIN }, input: { path: "shop.js" } }) }));
    assert.equal(limited_.status, 503);
    assert.match((await limited_.json()).error, /GitHub is limiting downloads/);

    // A visitor with no AI answers left isn't sent on to read files from GitHub (the fake internet would refuse).
    const spent = new Request("http://x", { headers: { "x-forwarded-for": "7.7.7.9" } });
    for (let i = 0; i < 15; i++) limited(spent, "ai", { minute: 15 });
    const late = await explain(new Request("http://x/api/explain", { method: "POST", headers: { "x-forwarded-for": "7.7.7.9" }, body: JSON.stringify({ repo: { owner: "corner", name: "shop", commit: MAIN }, input: { path: "shop.js" } }) }));
    assert.equal(late.status, 429);
  } finally {
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  }
});

test("a shared link gets a picture of the city, and a plain sign when there's no city", async () => {
  const { GET: picture } = await import("../app/picture/[owner]/[repo]/route.tsx");
  const get = (owner: string, name: string, query = "") => picture(new Request(`http://x/picture/${owner}/${name}${query}`, { headers: { "x-forwarded-for": "8.8.8.8" } }), { params: Promise.resolve({ owner, repo: name }) });

  const city = await get("corner", "shop");
  assert.equal(city.status, 200);
  assert.equal(city.headers.get("content-type"), "image/png");
  assert.match(city.headers.get("cache-control")!, /max-age=3600/);
  assert.ok((await city.arrayBuffer()).byteLength > 1000);

  const missing = await get("corner", "private-thing");
  assert.equal(missing.status, 200, "a sign without a city, so chat apps still show something");
  assert.match(missing.headers.get("cache-control")!, /max-age=60\b/, "and it isn't remembered for long");

  // A new map costs the same here as anywhere else.
  const busy = new Request("http://x", { headers: { "x-forwarded-for": "8.8.8.8" } });
  while (!limited(busy, "maps", MAPS)) { /* use up this visitor's maps */ }
  const refused = await get("corner", "brand-new");
  assert.equal(refused.status, 200, "still a sign");
  assert.match(refused.headers.get("cache-control")!, /max-age=60\b/, "but no city");

  assert.equal((await get("../etc", "x")).status, 404);
  assert.equal((await get("corner", "shop", "?ref=main")).status, 404, "only a whole commit number");
});

test("a repo with nothing to read says so, instead of opening an empty city", async () => {
  const open = (url: string) => analyze(new Request("http://x/api/analyze", { method: "POST", headers: { "x-forwarded-for": "4.4.4.5" }, body: JSON.stringify({ url }) }));
  const blank = await open("corner/blank");
  assert.equal(blank.status, 422);
  assert.match((await blank.json()).error, /^There's nothing to map in corner\/blank\. /);
  const pictures = await open("corner/pictures");
  assert.equal(pictures.status, 200, "pictures alone still make a small city");
  assert.equal((await pictures.json()).stats.files, 2);
});

test("a map is zipped once, however often and by whichever link it's opened", async () => {
  const open = async (url: string) => {
    const res = await analyze(new Request("http://x/api/analyze", { method: "POST", headers: { accept: "application/gzip", "x-forwarded-for": "3.3.3.3" }, body: JSON.stringify({ url }) }));
    assert.equal(res.headers.get("content-type"), "application/gzip");
    return Buffer.from(await res.arrayBuffer());
  };
  const sent = await open("corner/shop");
  const first = await getMap(repo());
  assert.deepEqual(JSON.parse(gunzipSync(sent).toString()), JSON.parse(JSON.stringify(first)), "the page gets the whole map");

  const zip = await zippedMap(first);
  assert.deepEqual(Buffer.from(zip), sent, "the route sends the zip that is kept");
  for (const ref of ["main", "main/src/index.js", ""]) assert.equal(await zippedMap(await getMap(repo(ref))), zip, `kept, not zipped again (${ref || "no branch"})`);
  assert.deepEqual(await open("https://github.com/corner/shop/tree/main"), sent);

  // Another branch, or the same commit by another name, is told apart.
  const dev = await zippedMap(await getMap(repo("Dev")));
  assert.notEqual(dev, zip);
  assert.equal(JSON.parse(gunzipSync(dev).toString()).repo.ref, "Dev");
});

test("a strange request gets a clear answer", async () => {
  const send = async (body: string) => {
    const res = await analyze(new Request("http://x/api/analyze", { method: "POST", body }));
    return `${res.status} ${(await res.json()).error ?? "a map"}`;
  };
  assert.match(await send("{"), /^400 Send JSON/);
  assert.match(await send("null"), /^400/);
  assert.match(await send('{"url":7}'), /^400 Paste a GitHub/);
  assert.match(await send(JSON.stringify({ url: `a${"/".repeat(1_000_000)}b` })), /^400 Use a link like/);
  assert.match(await send('{"url":"corner/shop"}'), /^200 a map/);
});

test("each kind of failure gets its own status, and the visitor a plain message", async () => {
  const send = async (url: string) => {
    const res = await analyze(new Request("http://x/api/analyze", { method: "POST", headers: { "x-forwarded-for": "4.4.4.4" }, body: JSON.stringify({ url }) }));
    return `${res.status} ${(await res.json()).error}`;
  };
  assert.match(await send("not a link"), /^400 Use a link like github\.com\/owner\/repo/);
  assert.match(await send("corner/private-shop"), /^404 Couldn't find corner\/private-shop/);
  assert.match(await send("https://github.com/corner/shop/tree/nope"), /^404 corner\/shop has no branch or tag called "nope"/);
  assert.match(await send("corner/empty"), /^422 corner\/empty is empty/);
  assert.match(await send("corner/limited"), /^503 GitHub is limiting downloads/);
  assert.match(await send("corner/broken"), /^502 GitHub had a problem sending corner\/broken/);
  assert.match(await send("corner/garbled"), /^502 The download from GitHub was damaged/);
  assert.match(await send("corner/offline"), /^502 GitHub couldn't be reached/);

  // A surprise: the details go to the server's log, never to the visitor.
  const logged: unknown[] = [];
  const realError = console.error;
  console.error = (...parts: unknown[]) => logged.push(...parts);
  try {
    const crash = await send("corner/crash");
    assert.match(crash, /^500 Something went wrong while making this map/);
    assert.ok(!crash.includes("secret"), crash);
  } finally {
    console.error = realError;
  }
  assert.ok(logged.some((part) => String(part instanceof Error ? part.message : part).includes("secret detail")), "the log has the details");
});

let later = 0;
/** Runs this with a pretend Gemini on the pretend internet, and a way to ask about the shop. */
async function withAi(run: (ask: (commit: string, text?: string) => Promise<{ id?: string; text: string; stops: unknown[] }>, says: (text: string, stops: unknown[]) => void) => Promise<void>) {
  const before = globalThis.fetch;
  let reply = { text: "The shop sells things.", stops: [{ path: "shop.js", title: "The shop", caption: "It sells." }] as unknown[], diagram: { boxes: [], arrows: [] } };
  globalThis.fetch = async (input, init) => {
    if (new URL(String(input)).hostname !== "gemini.example") return before(input, init);
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(reply) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } });
  };
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "pretend";
  process.env.GOOGLE_GENERATIVE_AI_BASE_URL = "https://gemini.example/v1beta";
  // Later than any pause after a database failure in the tests before this one.
  const real = Date.now, hours = (later += 1000);
  Date.now = () => real() + hours * 3600_000;
  try {
    const { POST: ask } = await import("../app/api/ask/route.ts");
    await run(async (commit, text = "How does the shop work?") => {
      const res = await ask(new Request("http://x/api/ask", { method: "POST", headers: { "x-forwarded-for": "6.6.6.1" }, body: JSON.stringify({ repo: { owner: "corner", name: "shop", commit }, input: { question: text } }) }));
      const answer = await res.json();
      assert.equal(res.status, 200, JSON.stringify(answer));
      return answer;
    }, (text, stops) => void (reply = { ...reply, text, stops }));
  } finally {
    Date.now = real;
    globalThis.fetch = before;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_BASE_URL;
  }
}

test("only an answer that was really saved gets a number for a short link", () => withAi(async (ask) => {
  assert.ok((await ask(MAIN)).id, "saved, so it has a number");

  // From someone's copy of the repo, so never saved. Also not when it comes from memory the second time.
  assert.equal((await ask(FORK)).id, undefined);
  assert.equal((await ask(FORK)).id, undefined, "from memory");

  // The database didn't take it.
  database = (method, key, body) => (method === "POST" ? new Response("full", { status: 500 }) : working(method, key, body));
  assert.equal((await ask(MAIN, "Where are the prices?")).id, undefined);
  assert.equal((await ask(MAIN, "Where are the prices?")).id, undefined, "from memory");
}));

test("an answer that found nothing isn't kept for everyone after", () => withAi(async (ask, says) => {
  const saved = () => [...rows.keys()].filter((key) => key.startsWith("ask:"));
  const shop = [{ path: "shop.js", title: "The shop", caption: "It sells." }];
  says("The project doesn't show that.", []);
  const nothing = await ask(MAIN);
  assert.deepEqual([nothing.stops, nothing.id, saved()], [[], undefined, []]);

  // The next server asks again, and this answer is worth keeping.
  restart();
  says("The shop sells things.", shop);
  assert.ok((await ask(MAIN)).id);
  const [key] = saved();
  assert.equal(saved().length, 1);

  // One that was saved before this rule makes way too.
  restart();
  await save(key, { question: "How does the shop work?", text: "The project doesn't show that.", stops: [], diagram: null, by: "ai" });
  assert.equal((await ask(MAIN)).stops.length, 1);
  restart();
  says("Not asked again.", shop);
  assert.equal((await ask(MAIN)).text, "The shop sells things.", "the better answer took its place");
}));

// --- The line of maps waiting to be made ---

const turns = () => (globalThis as { repoPolisTurns?: { busy: number; waiting: unknown[] } }).repoPolisTurns!;
const until = async (ready: () => boolean) => {
  for (let i = 0; !ready(); i++) {
    if (i > 1000) throw new Error("timed out");
    await new Promise((go) => setTimeout(go, 2));
  }
};
const openMap = (name: string, visitor: string, signal?: AbortSignal) =>
  analyze(new Request("http://x/api/analyze", { method: "POST", headers: { "x-forwarded-for": visitor }, body: JSON.stringify({ url: `corner/${name}` }), signal }));

test("at most 10 maps wait their turn, and the next visitor is told to come back", { timeout: 10_000 }, async () => {
  let open!: () => void;
  gate = new Promise((go) => (open = go));
  const waiting = Array.from({ length: 13 }, (_, i) => openMap(`slow${i}`, `10.0.1.${i}`));
  await until(() => turns().busy === 3 && turns().waiting.length === 10);

  // This visitor has one new map left this minute.
  const late = new Request("http://x", { headers: { "x-forwarded-for": "10.0.1.99" } });
  for (let i = 0; i < MAPS.minute - 1; i++) limited(late, "maps", MAPS);
  const refused = await openMap("slow-late", "10.0.1.99");
  assert.equal(refused.status, 503);
  assert.match((await refused.json()).error, /busy making other maps\. Try again in a minute/);
  assert.ok(!slowOnes.includes("slow-late"), "never downloaded");

  open();
  assert.deepEqual([...new Set((await Promise.all(waiting)).map((res) => res.status))], [200], "everyone in the line gets their map");
  assert.deepEqual([turns().busy, turns().waiting.length], [0, 0]);
  assert.equal((await openMap("after-the-rush", "10.0.1.99")).status, 200, "being told to come back didn't use up a map");
});

test("a map whose visitor left before its turn is never made, but someone else waiting for it still gets it", { timeout: 10_000 }, async () => {
  let open!: () => void;
  gate = new Promise((go) => (open = go));
  const busy = [0, 1, 2].map((i) => openMap(`slow${i}`, `10.0.2.${i}`));
  await until(() => turns().busy === 3);

  const leaving = new AbortController(), leavingToo = new AbortController();
  const left = openMap("slow-left", "10.0.2.10", leaving.signal);
  const sharedLeft = openMap("slow-shared", "10.0.2.11", leavingToo.signal);
  await until(() => turns().waiting.length === 2);
  const stays = openMap("slow-shared", "10.0.2.12"); // the same map, so it waits for the work above
  leaving.abort();
  leavingToo.abort();
  await until(() => turns().waiting.length === 1); // out of the line straight away, not when its turn comes
  await Promise.all([left, sharedLeft]);

  open();
  const statuses = (await Promise.all([...busy, stays])).map((res) => res.status);
  assert.deepEqual(statuses, [200, 200, 200, 200]);
  assert.deepEqual(slowOnes.sort(), ["slow-shared", "slow0", "slow1", "slow2"], "the map nobody waits for anymore is never downloaded");
  assert.deepEqual([turns().busy, turns().waiting.length], [0, 0]);
});

test("a map keeps its place in the line while anyone still waits for it", { timeout: 10_000 }, async () => {
  let open!: () => void;
  gate = new Promise((go) => (open = go));
  const others = Array.from({ length: 12 }, (_, i) => openMap(`slow${i}`, `10.0.3.${i}`));
  await until(() => turns().busy === 3 && turns().waiting.length === 9);

  const leaving = new AbortController();
  const first = openMap("slow-shared", "10.0.3.20", leaving.signal); // 10th in the line
  await until(() => turns().waiting.length === 10);
  const second = openMap("slow-shared", "10.0.3.21"); // the same map, so it waits for the same work
  await new Promise((go) => setTimeout(go, 50));

  leaving.abort();
  // Straight away: a place given up even for a moment can be taken by someone new.
  assert.equal(turns().waiting.length, 10, "still in its place, for the second visitor");
  await first;
  await new Promise((go) => setTimeout(go, 50));
  assert.equal(turns().waiting.length, 10);
  assert.equal((await openMap("slow-new", "10.0.3.22")).status, 503, "so the line is still full");

  open();
  const statuses = (await Promise.all([...others, second])).map((res) => res.status);
  assert.deepEqual([...new Set(statuses)], [200]);
  assert.equal(slowOnes.filter((name) => name === "slow-shared").length, 1, "made once");
});

test("work its first visitor may not start is started for the next, whichever copy of the code said no", async () => {
  // Next.js can give each route its own copy of our files. Another copy's "too many" isn't this copy's TooMany class.
  const refused = cached("test:shared", async () => {
    throw new Problem("That's a lot in a short time. Wait a minute, then try again.", 429);
  });
  const mine = cached("test:shared", async () => "made for me");
  await assert.rejects(refused, /a lot in a short time/);
  assert.equal(await mine, "made for me", "another visitor's limit isn't mine");
});

test("one map keeps only a few zips, however many names it's opened by", async () => {
  // A repo's owner can push hundreds of branches at one commit, and open the city by each of them.
  const map = await getMap(repo());
  const byName = (ref: string) => zippedMap({ ...map, repo: { ...map.repo, ref } });
  const oldest = await byName("v0");
  for (let i = 1; i <= 10; i++) await byName(`v${i}`);
  assert.equal(await byName("v10"), await byName("v10"), "the newest is kept");
  assert.notEqual(await byName("v0"), oldest, "the oldest was let go, so it's zipped again");
});

test("a problem is still told apart from other errors, without an extra line in the server's log", async () => {
  const { inspect } = await import("node:util");
  const { isProblem } = await import("../lib/problem.ts");
  const problem = new Problem("Couldn't find corner/shop.", 404);
  assert.ok(isProblem(problem) && !isProblem(new Error("x")) && !isProblem(null));
  assert.ok(!inspect(problem).includes("repopolis.problem"), inspect(problem));
});
