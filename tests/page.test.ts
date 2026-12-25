// The parts of the city page that can be checked without a browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { legendKey } from "../lib/city/legend.ts";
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
