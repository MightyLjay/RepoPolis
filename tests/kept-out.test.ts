// Projects that keep files out of their downloads, with "export-ignore" in ".gitattributes". An archive from GitHub comes without those.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { mapGitHubRepo } from "../lib/map-github.ts";
import { notInDownload } from "../lib/words.ts";
import { archive } from "./archive.ts";

const code = { "src/Client.php": "<?php\nclass Client {\n  public function send() { return new Request(); }\n}\n", "src/Request.php": "<?php\nclass Request {}\n" };

/** Maps a project whose archive holds `inside`, while GitHub has `outside` too. Also gives the files we asked for one by one. */
async function mapOf(t: TestContext, inside: Record<string, string>, outside: Record<string, string | number> = {}) {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL) => {
    const url = new URL(String(input));
    if (url.hostname === "codeload.github.com") return new Response(new Uint8Array(archive(inside)));
    assert.equal(url.hostname, "raw.githubusercontent.com", url.href);
    const path = decodeURIComponent(url.pathname.split("/").slice(4).join("/")), found = outside[path];
    assert.equal(url.pathname.split("/")[3], "a".repeat(40), "at the same commit as the archive");
    asked.push(path);
    return typeof found === "string" ? new Response(found) : new Response("", { status: found ?? 404 });
  });
  const { map } = await mapGitHubRepo({ owner: "corner", name: "shop", ref: "" });
  return { map, asked, paths: map.files.map((f) => f.path) };
}

test("a readme that's kept out of the download is on the map all the same", async (t) => {
  const { map, paths } = await mapOf(t, { ...code, ".gitattributes": "* text=auto\n/README.md export-ignore\n/tests export-ignore\n.github/ export-ignore\n" }, { "README.md": "# Shop\n\nSells things.\n" });
  assert.ok(paths.includes("README.md"), paths.join());
  assert.equal(highlightsTour(map).stops[0].path, "README.md");
  assert.deepEqual(map.stats.keptOut, ["tests", ".github"]);
  assert.equal(notInDownload(map.stats.keptOut!), "The project keeps tests and .github out of its downloads, so they can't be on this map.");
});

test("also when .gitattributes keeps itself out, or all documents at once", async (t) => {
  const { paths, map } = await mapOf(t, code, { ".gitattributes": "/.git* export-ignore\n/*.md export-ignore\n/phpunit.xml.dist export-ignore\n/CHANGELOG.md export-ignore\n", "README.md": "# Shop\n", "phpunit.xml.dist": "<phpunit/>\n" });
  assert.deepEqual(paths, ["phpunit.xml.dist", "README.md", "src/Client.php", "src/Request.php"]);
  assert.equal(map.stats.keptOut, undefined, "a CHANGELOG.md that isn't there is nothing to tell about");
});

test("a question about the tests says where they are", async (t) => {
  const { map } = await mapOf(t, { ...code, "src/Latest.php": "<?php\nclass TestedClient {}\n", ".gitattributes": "/tests export-ignore\n" });
  const answer = answerBySearch(map, "How is it tested?");
  assert.match(answer.text, /^The project has tests, but keeps them out of its downloads/);
  assert.deepEqual(answer.stops, []);
  assert.ok(answerBySearch(map, "How is a request sent?").stops.length, "other questions get their answer");
});

test("nothing is asked that isn't needed, and nothing goes wrong", async (t) => {
  const plain = await mapOf(t, { ...code, ".gitattributes": "*.php text\n# /src export-ignore\n/src export-ignore\n/src -export-ignore\n../../other/repo/main/a.md export-ignore\n" });
  assert.deepEqual(plain.asked, []);
  assert.equal(plain.map.stats.keptOut, undefined);

  // GitHub can be busy. Then the map comes without the file, and says so.
  const busy = await mapOf(t, { ...code, ".gitattributes": "/README.md export-ignore\n" }, { "README.md": 429 });
  assert.equal(busy.map.stats.files, 3);
  assert.equal(notInDownload(busy.map.stats.keptOut!), "The project keeps README.md out of its downloads, so it can't be on this map.");

  const many = await mapOf(t, { ...code, ".gitattributes": Array.from({ length: 5000 }, (_, i) => `/part${i} export-ignore`).join("\n") });
  assert.equal(many.asked.length, 40);
  assert.equal(notInDownload(many.map.stats.keptOut!), "The project keeps part0, part1, part2, part3 and 36 more out of its downloads, so they can't be on this map.");
});

test("a project that keeps nearly everything out says only that", async (t) => {
  const { map, paths } = await mapOf(t, { ...code, ".gitattributes": "* export-ignore\n/src !export-ignore\n/src/** !export-ignore\n" }, { "README.md": "# Shop\n" });
  assert.ok(paths.includes("README.md"));
  assert.match(notInDownload(map.stats.keptOut!), /only a part of its files/);
});
