// Builds a small repo in several languages, maps it, and checks the roads come out right.
//   npm run selftest
// It tells you whether tree-sitter or the regex fallback did the reading.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildRepoMap } from "../lib/analyze.ts";
import { LANGUAGES } from "../lib/languages.ts";
import { readLocalFolder } from "../lib/local.ts";
import { nodeParser } from "../lib/parser-node.ts";

const SAMPLE: Record<string, string> = {
  "package.json": `{ "name": "sample" }\n`,
  "app/login/page.tsx": `import { Form } from "@/components/Form";\nimport { useAuth } from "../../lib/auth/useAuth";\nimport { useState } from "react";\nexport default function Page() { return null; }\n`,
  "components/Form.tsx": `import Button from "./Button";\nimport { z } from "zod";\nexport function Form() { return null; }\n`,
  "components/Button.tsx": `import React from "react";\nexport default function Button() { return null; }\n`,
  "lib/auth/useAuth.ts": `import { login } from "./loginApi.js";\nexport * from "./session";\nexport function useAuth() { return login; }\n`,
  "lib/auth/loginApi.ts": `const users = require("../../db/users");\nexport const login = () => users;\n`,
  "lib/auth/session.ts": `export const session = {};\n`,
  "db/users.js": `module.exports = [];\n`,
  "py/shop/__init__.py": ``,
  "py/shop/cart.py": `from .models import Item\nfrom . import pricing\nimport requests\n`,
  "py/shop/models.py": `from dataclasses import dataclass\n\n@dataclass\nclass Item:\n    name: str\n`,
  "py/shop/pricing.py": `from shop.models import Item\n`,
  "go/cmd/server/main.go": `package main\n\nimport (\n\t"fmt"\n\t"example.com/shop/internal/store"\n)\n\nfunc main() { fmt.Println(store.Name) }\n`,
  "go/internal/store/store.go": `package store\n\nconst Name = "store"\n`,
  "rust/src/main.rs": `mod db;\nuse crate::db::pool;\nuse serde::Serialize;\nfn main() {}\n`,
  "rust/src/db/mod.rs": `pub mod pool;\n`,
  "rust/src/db/pool.rs": `pub fn connect() {}\n`,
  "c/main.c": `#include "util.h"\n#include <stdio.h>\nint main(void) { return 0; }\n`,
  "c/util.h": `int add(int a, int b);\n`,
  "java/src/main/java/com/acme/App.java": `package com.acme;\n\nimport com.acme.service.Greeter;\nimport java.util.List;\n\npublic class App {}\n`,
  "java/src/main/java/com/acme/service/Greeter.java": `package com.acme.service;\n\npublic class Greeter {}\n`,
  "ruby/app.rb": `require_relative "lib/helper"\nrequire "json"\n`,
  "ruby/lib/helper.rb": `module Helper; end\n`,
  "styles/main.scss": `@use "variables";\nbody { color: red; }\n`,
  "styles/_variables.scss": `$brand: #5b4fd6;\n`,
  "node_modules/left-pad/index.js": `module.exports = () => {};\n`,
};

const EXPECTED_ROADS: [string, string][] = [
  ["app/login/page.tsx", "components/Form.tsx"],
  ["app/login/page.tsx", "lib/auth/useAuth.ts"],
  ["components/Form.tsx", "components/Button.tsx"],
  ["lib/auth/useAuth.ts", "lib/auth/loginApi.ts"],
  ["lib/auth/useAuth.ts", "lib/auth/session.ts"],
  ["lib/auth/loginApi.ts", "db/users.js"],
  ["py/shop/cart.py", "py/shop/models.py"],
  ["py/shop/cart.py", "py/shop/pricing.py"],
  ["py/shop/pricing.py", "py/shop/models.py"],
  ["go/cmd/server/main.go", "go/internal/store"],
  ["rust/src/main.rs", "rust/src/db/mod.rs"],
  ["rust/src/main.rs", "rust/src/db/pool.rs"],
  ["rust/src/db/mod.rs", "rust/src/db/pool.rs"],
  ["c/main.c", "c/util.h"],
  ["java/src/main/java/com/acme/App.java", "java/src/main/java/com/acme/service/Greeter.java"],
  ["ruby/app.rb", "ruby/lib/helper.rb"],
  ["styles/main.scss", "styles/_variables.scss"],
];

const EXPECTED_PACKAGES = ["react", "zod", "requests", "dataclasses", "fmt", "serde", "stdio.h", "java.util", "json"];

async function main() {
  const dir = mkdtempSync(join(tmpdir(), "repoatlas-"));
  try {
    for (const [path, content] of Object.entries(SAMPLE)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    const { files, skipped, truncated } = readLocalFolder(dir);
    const map = await buildRepoMap({ repo: { source: "local", name: "sample", ref: "local" }, files, skipped, truncated }, nodeParser);

    const roads = new Set(map.edges.map((e) => `${e.from} → ${e.to}`));
    const packages = new Set(map.files.flatMap((f) => f.external));
    let failures = 0;

    for (const [from, to] of EXPECTED_ROADS) {
      const ok = roads.has(`${from} → ${to}`);
      if (!ok) failures++;
      console.log(`${ok ? "ok  " : "MISS"}  ${from} → ${to}`);
    }
    for (const name of EXPECTED_PACKAGES) {
      const ok = packages.has(name);
      if (!ok) failures++;
      console.log(`${ok ? "ok  " : "MISS"}  outside package: ${name}`);
    }
    const leaked = map.files.some((f) => f.path.startsWith("node_modules/"));
    if (leaked) failures++;
    console.log(`${leaked ? "MISS" : "ok  "}  node_modules left off the map`);

    // The roads can all be right even when only regex ran, so check who did the reading too.
    const notRead = map.files.filter((f) => LANGUAGES[f.language]?.grammar && f.parsedBy !== "tree-sitter");
    if (notRead.length || map.stats.parserNote) failures++;
    console.log(`${notRead.length || map.stats.parserNote ? "MISS" : "ok  "}  tree-sitter read every file it has rules for`);
    for (const f of notRead) console.log(`        not read: ${f.path}`);

    const s = map.stats;
    console.log(`\n${s.files} files, ${s.edges} roads, ${map.districts.length} districts: ${map.districts.map((d) => d.path).join(", ")}`);
    console.log(`Read with tree-sitter: ${s.parsedFiles}, estimated with regex: ${s.estimatedFiles}`);
    if (s.parserNote) console.log(s.parserNote);
    console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
    process.exitCode = failures ? 1 : 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

main();
