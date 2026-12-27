// The parts of the city page that can be checked without a browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { answerShot } from "../lib/city/framing.ts";
import { planCity } from "../lib/city/layout.ts";
import { legendKey } from "../lib/city/legend.ts";
import { kindOfPasted, openFromLink } from "../lib/city/places.ts";
import { webglCheck } from "../lib/city/webgl.ts";
import { loadMap, OLD_BROWSER } from "../lib/load-map.ts";
import { answerBySearch, hasFirstTour, highlightsTour } from "../lib/local-answer.ts";
import { mapOf } from "./helpers.ts";

test("the map key's road counts are worked out once per map, not again on every hover", async () => {
  const map = await mapOf({
    "index.html": `<a href="about.html">About</a><img src="logo.png">`, "about.html": "", "logo.png": "",
    "js/app.js": `import "./util.js"; location.href = "about.html";`, "js/util.js": "",
  });
  const key = legendKey(map);
  assert.equal(legendKey(map), key);
  assert.deepEqual({ estimated: key.estimated, types: [...key.types].sort(), languages: key.languages.map((l) => l.name) }, {
    estimated: 1,
    types: ["import", "link", "media"],
    languages: ["HTML", "JavaScript", "Images"],
  });
  // Another map has counts of its own.
  assert.equal(legendKey(await mapOf({ "a.js": "" })).estimated, 0);
});

test("a project with only pictures isn't offered a first tour of nothing", async () => {
  const pictures = await mapOf({ "logo.png": "", "photos/beach.jpg": "", "photos/hill.webp": "" });
  assert.equal(highlightsTour(pictures).stops.length, 0);
  assert.equal(hasFirstTour(pictures), false);
  // A readme is enough for a tour of one stop, and so is one file of code, or of tests.
  const projects: Record<string, string>[] = [{ "README.md": "# Holiday photos" }, { "main.py": "print(1)" }, { "tests/test_photos.py": "def test_count(): pass" }];
  for (const project of projects) {
    const map = await mapOf({ ...project, "logo.png": "" });
    assert.equal(hasFirstTour(map), true, Object.keys(project)[0]);
    assert.ok(highlightsTour(map).stops.length > 0);
  }
  // Files with nothing to read in them, like data, don't make a tour either.
  const data = await mapOf({ "prices.csv": "a,b", "logo.png": "" });
  assert.equal(highlightsTour(data).stops.length, 0);
  assert.equal(hasFirstTour(data), false);
});

test("a link to a file or folder that isn't on the map opens the city with a note saying so", async () => {
  const plan = planCity(await mapOf({ "src/app.ts": `import "./util.ts";`, "src/util.ts": "", "docs/guide.md": "# Guide" }));
  const app = plan.byPath.get("src/app.ts")!;
  assert.deepEqual(openFromLink(plan, "file:src/app.ts"), { place: { kind: "building", index: app, byClick: false }, note: "" });
  assert.equal(openFromLink(plan, "folder:src").place?.kind, "district");
  assert.deepEqual(openFromLink(plan, ""), { place: null, note: "" });

  assert.deepEqual(openFromLink(plan, "file:src/old.ts"), {
    place: null,
    note: "That file isn't in this city: src/old.ts. It may have been moved or deleted, or be one of the files the map leaves out.",
  });
  assert.equal(openFromLink(plan, "folder:lib").note, "That folder isn't in this city: lib. It may have been moved or deleted, or hold only files the map leaves out.");
  // The note is plain text, whatever the link says. The page shows it as text, never as markup.
  assert.match(openFromLink(plan, "file:<script>alert(1)</script>").note, /^That file isn't in this city: <script>alert\(1\)<\/script>\./);
});

test("the check for 3D support gives its drawing context back, and is made only once", () => {
  let made = 0;
  let given = 0;
  const check = webglCheck(() => {
    made++;
    return { getContext: () => ({ getExtension: () => ({ loseContext: () => void given++ }) }) };
  });
  assert.equal(check(), true);
  assert.equal(check(), true);
  assert.deepEqual({ made, given }, { made: 1, given: 1 });

  assert.equal(webglCheck(() => ({ getContext: () => null }))(), false);
  // A browser that can't give it back early, and one that throws instead of saying no.
  assert.equal(webglCheck(() => ({ getContext: () => ({ getExtension: () => null }) }))(), true);
  assert.equal(webglCheck(() => ({ getContext: () => { throw new Error("blocked"); } }))(), false);
});

test("a browser too old to unpack a city is asked to update, before anything is downloaded", async () => {
  const kept = { fetch: globalThis.fetch, unpack: Object.getOwnPropertyDescriptor(globalThis, "DecompressionStream")! };
  const asked: string[] = [];
  const zipped = gzipSync(JSON.stringify({ files: [] }));
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return new Response(zipped, { headers: { "content-type": "application/gzip" } });
  };
  try {
    // Safari before 16.4 has no DecompressionStream.
    delete (globalThis as { DecompressionStream?: unknown }).DecompressionStream;
    await assert.rejects(loadMap("https://github.com/a/b", new AbortController().signal), { message: OLD_BROWSER, final: true });
    assert.deepEqual(asked, []);
    // On an iPhone or iPad every browser is Safari underneath, so another browser there wouldn't help.
    assert.equal(OLD_BROWSER, "Your browser is too old to open this city. Please update it: Safari needs version 16.4 or newer, which comes with iOS 16.4 on an iPhone or iPad. Or open the link on a computer.");

    Object.defineProperty(globalThis, "DecompressionStream", kept.unpack);
    assert.deepEqual(await loadMap("https://github.com/a/b", new AbortController().signal), { files: [] });
    assert.deepEqual(asked, ["/api/analyze"]);
  } finally {
    globalThis.fetch = kept.fetch;
    Object.defineProperty(globalThis, "DecompressionStream", kept.unpack);
  }
});

test("the page knows when trying again can't help", async (t) => {
  const real = globalThis.fetch;
  t.after(() => void (globalThis.fetch = real));
  const answer = async (status: number) => {
    globalThis.fetch = async () => Response.json({ error: "What went wrong." }, { status });
    return loadMap("https://github.com/a/b", new AbortController().signal).catch((err) => [err.message, err.final]);
  };
  assert.deepEqual(await answer(422), ["What went wrong.", true]); // too big, or nothing to map
  for (const status of [404, 429, 500, 502, 503, 504]) assert.deepEqual(await answer(status), ["What went wrong.", false], String(status));
});

test("a new answer with no stops shows the whole city, not the old answer's last stop", async () => {
  const plan = planCity(await mapOf({ "src/app.ts": `import "./util.ts";`, "src/util.ts": "", "docs/guide.md": "# Guide" }));
  const at = (path: string) => plan.byPath.get(path)!;
  const stop = (path: string) => ({ path, title: "The door" });
  assert.deepEqual(answerShot(plan, [stop("src/app.ts"), stop("src/util.ts")]), {
    kind: "stops",
    stops: [{ index: at("src/app.ts"), sign: "1. The door" }, { index: at("src/util.ts"), sign: "2. The door" }],
  });
  // A stop that isn't on the map has no sign, but the others keep their number.
  assert.deepEqual(answerShot(plan, [stop("src/gone.ts"), stop("src/util.ts")]), { kind: "stops", stops: [{ index: at("src/util.ts"), sign: "2. The door" }] });
  // "No file or function name matches your question" has no stops. The camera used to stay where the last tour left it.
  assert.deepEqual(answerShot(plan, []), { kind: "overview" });
  assert.deepEqual(answerShot(plan, [stop("src/gone.ts")]), { kind: "overview" });
});

test("a pasted GitHub link to a file that isn't on the map is still called a file", async () => {
  // github.com/o/r/blob/main/package-lock.json becomes ?ref=main/package-lock.json: whether it was a file or a folder is lost.
  const map = await mapOf({ "src/app.ts": "", "docs/guide.md": "# Guide", "package-lock.json": "{}" });
  assert.equal(map.files.some((f) => f.path === "package-lock.json"), false);
  const paths = map.files.map((f) => f.path);
  assert.deepEqual(
    ["src/app.ts", "src", "docs", "package-lock.json", "dist/app.min.js", "src/old.ts", "vendor"].map((path) => kindOfPasted(paths, path)),
    ["file", "folder", "folder", "file", "file", "file", "folder"],
  );
});

test("a project with nothing to tour never says \"0 stops\", whichever way the tour is asked for", async () => {
  const pictures = await mapOf({ "logo.png": "", "photos/beach.jpg": "" });
  const none = "This project has no code, tests or readme to stop at, so there's no tour.";
  assert.equal(highlightsTour(pictures).text, none);
  // A general question typed into the search box leads to the same tour.
  for (const question of ["How does this work?", "What is this project?"]) {
    assert.deepEqual([answerBySearch(pictures, question).text, answerBySearch(pictures, question).stops.length], [none, 0]);
  }
});

test("with AI, a project of documents or settings still gets a first tour, and pictures or secrets alone still don't", async () => {
  const docs = await mapOf({ "docs/guide.md": "# Guide", "config.yml": "port: 80", "logo.png": "" });
  assert.equal(hasFirstTour(docs), false);
  assert.equal(hasFirstTour(docs, true), true);
  assert.equal(hasFirstTour(await mapOf({ "logo.png": "", "photos/beach.jpg": "" }), true), false);
  // The AI is never sent a .env file, so it can't tour one.
  assert.equal(hasFirstTour(await mapOf({ ".env": "KEY=1", "logo.png": "" }), true), false);
});
