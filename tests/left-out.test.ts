// Files that aren't read, but get a building because a page links to them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRepoMap } from "../lib/analyze.ts";
import { folderRule, isOnlyABuild } from "../lib/files.ts";
import { readFileList } from "../lib/folder.ts";
import { nodeParser } from "../lib/parser-node.ts";
import { planCity } from "../lib/city/layout.ts";
import { highlightsTour } from "../lib/local-answer.ts";

/** What a browser hands over after someone picks a folder. */
const picked = (project: Record<string, string>) =>
  Object.entries(project).map(([path, text]) => Object.assign(new File([text], path.split("/").pop()!), { webkitRelativePath: `site/${path}` }));

async function mapPicked(project: Record<string, string>) {
  const folder = await readFileList(picked(project));
  const files = await Promise.all(folder.files.map(async ({ path, file }) => ({ path, content: await file.text(), bytes: file.size })));
  return buildRepoMap({ repo: { source: "local", name: "site", ref: "" }, files, skipped: folder.skipped, truncated: false, leftOut: folder.leftOut }, nodeParser);
}

const SITE = {
  "index.html": `<link rel="stylesheet" href="vendor/bootstrap/bootstrap.min.css">
    <script src="vendor/jquery.min.js"></script><script src="js/app.js"></script>
    <a href="docs/price list.pdf">Prices</a><a href="docs/gone.pdf">Gone</a><img src="dist/logo.png">
    <script type="module">import { go } from "./vendor/three/three.module.js"; go();</script>`,
  "js/app.js": "export const a = 1;",
  "vendor/bootstrap/bootstrap.min.css": "a{}", "vendor/bootstrap/unused.min.css": "a{}", "vendor/jquery.min.js": "x()", "vendor/three/three.module.js": "export const go = 1",
  "docs/price list.pdf": "%PDF", "docs/secret plans.pdf": "%PDF", "dist/logo.png": "png", "dist/app.js": "y()",
  "node_modules/left/pad.js": "z()",
};

test("libraries, built files and PDFs get a building when a page links to them, and only then", async () => {
  const map = await mapPicked(SITE);
  assert.deepEqual(map.files.map((f) => f.path), ["dist/logo.png", "docs/price list.pdf", "index.html", "js/app.js", "vendor/bootstrap/bootstrap.min.css", "vendor/jquery.min.js", "vendor/three/three.module.js"]);
  const jquery = map.files.find((f) => f.path === "vendor/jquery.min.js")!;
  assert.deepEqual([jquery.unread, jquery.language, jquery.lines, jquery.bytes, jquery.importedBy, jquery.symbols], [true, "javascript", 0, 3, 1, undefined]);
  assert.deepEqual(map.edges.map((e) => `${e.to} ${e.type}${e.estimated ? " estimated" : ""}`).sort(), [
    "dist/logo.png media", "docs/price list.pdf link", "js/app.js import", "vendor/bootstrap/bootstrap.min.css import", "vendor/jquery.min.js import", "vendor/three/three.module.js import",
  ]);
  // They're part of the city, but not of a tour through the code.
  assert.equal(planCity(map).buildings.length, 7);
  assert.ok(!highlightsTour(map).stops.some((s) => s.path.startsWith("vendor/")));
});

test("a folder that holds only a finished website is read like any other", async () => {
  const map = await mapPicked({ "README.md": "# Site", "dist/index.html": '<script src="app.js"></script>', "dist/app.js": "function start() {}\nstart();", "dist/extra.js": "var b = 2;" });
  assert.deepEqual(map.files.map((f) => f.path), ["dist/app.js", "dist/extra.js", "dist/index.html", "README.md"]);
  assert.equal(map.files[0].lines, 2);
  assert.equal(map.files[0].unread, undefined);
  // With its source next to it, the finished version stays out.
  const both = await mapPicked({ "src/app.js": "function start() {}", "dist/index.html": "<p>", "dist/app.js": "x()" });
  assert.deepEqual(both.files.map((f) => f.path), ["src/app.js"]);
  assert.equal(isOnlyABuild([{ path: "README.md" }], []), false);
});

test("folders made by tools are never opened", () => {
  assert.equal(folderRule("node_modules/x/dist"), "never");
  assert.equal(folderRule("vendor/x"), "names");
  assert.equal(folderRule("dist/js"), "names");
  assert.equal(folderRule("dist/js", true), "read");
  assert.equal(folderRule("vendor", true), "names", "copied code stays unread, also in a finished website");
  assert.equal(folderRule("src/distance"), "read");
});
