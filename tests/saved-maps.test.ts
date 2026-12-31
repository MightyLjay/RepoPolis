// A finished map is saved for good. So when a map of the same files comes out better, the saved ones have to go, or
// visitors of a project that was opened before would never see the improvement.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { mapKey } from "../lib/server/maps.ts";
import { mapOf } from "./helpers.ts";

/** A bit of everything a map can say: the author's words in several languages, pieces, roads, links and settings. */
const SAMPLE = {
  "README.md": "# Corner shop\n\nSee [the rules](docs/rules.md).\n\n```js\nopenShop();\n```\n",
  "docs/rules.md": "---\ntitle: House rules\n---\n\nBe kind.\n",
  "index.html": '<!doctype html><title>Corner shop</title><link rel="stylesheet" href="style.css"><script src="src/index.js"></script>\n',
  "style.css": "/* Colours of the shop. */\nbody { color: green }\n",
  "package.json": '{ "name": "corner-shop" }\n',
  "setup.sh": "#!/bin/bash\n# Exit when a command fails\nset -e\n\n# Gets the shop ready.\nnpm install\n",
  "src/index.js": '// install bread first:\n// $ npm install bread\n\nimport { openShop } from "./shop.js";\n\nopenShop();\n',
  "src/shop.js": '// npm run shop -- --open\n//\n// Opens the shop, and keeps count of the bread.\nimport { count } from "./count.ts";\n\nexport function openShop() {\n  count();\n}\n',
  "src/count.ts": "// Thirty seconds, in milliseconds.\nconst WAIT = 30_000;\n\n/** How many loaves are left. */\nexport const count = () => WAIT;\n",
  "api/app.py": `import os\n\n\ndef _hide():\n    pass\n\n\nclass Bakery:\n    """The bakery sells everything. It does more."""\n\n${["open", "close", "bake", "sell"].map((name) => `    def ${name}(self):\n        pass\n`).join("\n")}`,
  "api/two.py": 'from app import Bakery\n\n\nclass Oven:\n    """Bakes bread."""\n\n\nclass Shelf(Bakery):\n    """Shows bread."""\n',
  "lib/till.rb": "# frozen_string_literal: true\n\n# Adds up what you buy.\nmodule Shop\n  class Till\n    def add(price)\n    end\n  end\nend\n",
  "go/main.go": "// Copyright 2024 Someone. All rights reserved.\n\n// Package main counts bread.\npackage main\n\nfunc main() {}\n",
  "java/Gson.java": "package a;\n\n/**\n * This is the main class for using {@link Gson}. It <b>turns</b> objects into text.\n */\npublic final class Gson {\n  void toJson() {}\n}\n",
  "notes/01.1-Bread.ipynb": JSON.stringify({ cells: [{ cell_type: "code", source: ["# not a title"] }, { cell_type: "markdown", source: ["# Baking bread\n", "Slowly."] }] }),
  ".github/workflows/test.yml": "# Runs the tests for every change.\nname: Tests\non: push\n",
};

test("saved maps from before an improvement aren't used any more", async () => {
  const { files, edges } = await mapOf(SAMPLE);
  const print = createHash("sha256").update(JSON.stringify([files, edges])).digest("hex").slice(0, 12);
  const version = mapKey({ owner: "corner", name: "shop", ref: "" }, "c".repeat(40)).split(":")[1];
  // When this fails, the same files give another map than before. If it's better, or has another shape, raise VERSION in
  // lib/server/maps.ts by one. Then put the new version and the new print here.
  assert.deepEqual({ version, print }, { version: "17", print: "1fa67c8a941b" });
});
