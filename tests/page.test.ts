// The parts of the city page that can be checked without a browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { legendKey } from "../lib/city/legend.ts";
import { hasFirstTour, highlightsTour } from "../lib/local-answer.ts";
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
