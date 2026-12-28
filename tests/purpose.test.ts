import assert from "node:assert/strict";
import { test } from "node:test";
import { openingWords } from "../lib/opening.ts";
import { filesToExplain, foldersToRead, purposesOf } from "../lib/purpose.ts";
import { mapOf } from "./helpers.ts";

/** The purposes of a small made-up project, as { path: text }. */
async function purposes(project: Record<string, string>) {
  const all = purposesOf(await mapOf(project));
  return Object.fromEntries([...all].map(([path, p]) => [path, p.text]));
}

test("a file's own first comment says what it's for", () => {
  const says = (path: string, content: string) => openingWords(path, content);
  assert.equal(says("a.tsx", '"use client";\n\n// The city page: the 3D view with everything\n// around it. It keeps track of a lot.\nimport x from "y";\n'), "The city page: the 3D view with everything around it.");
  assert.equal(says("a.css", "/* Lexend, for everything the app says.\n   One file. */\n@font-face {}\n"), "Lexend, for everything the app says.");
  assert.equal(says("a.ts", "/**\n * Straight-line distance between two points\n * in kilometres.\n * @param a one\n */\nexport function km() {}\n"), "Straight-line distance between two points in kilometres.");
  assert.equal(says("a.py", '#!/usr/bin/env python\n# -*- coding: utf-8 -*-\n"""\nTagged JSON\n~~~~~~~~~~~\n\nA compact representation for :class:`~flask.App` data\ntypes. More.\n"""\nimport json\n'), "A compact representation for App data types.");
  assert.equal(says("a.rs", "//! Keeps strange file names from changing the terminal.\n\nuse std::fmt;\n"), "Keeps strange file names from changing the terminal.");
  assert.equal(says("a.php", "<?php\n\n// Sends the newsletter to everyone on the list.\ndeclare(strict_types=1);\n"), "Sends the newsletter to everyone on the list.");
  assert.equal(says("a.sql", "-- Creates the empty tables.\nDROP TABLE x;\n"), "Creates the empty tables.");
  assert.equal(says("a.sh", "#!/bin/bash\n#\n# Create an archive of the project\n#\n# Expected variables:\nset -e\n"), "Create an archive of the project.");
  assert.equal(says("ci.yml", "# The same checks you can run yourself (see README.md).\nname: CI\n"), "The same checks you can run yourself (see README.md).");
  assert.equal(says("a.html", "<!DOCTYPE html>\n<html><head>\n<title>Our  bakery &amp; shop</title></head></html>"), "Our bakery & shop");
  assert.equal(says("docs/a.md", "---\ntitle: x\n---\n\n[badge](x)\n\n# Getting **started** with `npm`\n\nText.\n"), "Getting started with npm");
});

test("licences, tool notes and other small print aren't what a file is for", () => {
  const nothing = (path: string, content: string) => assert.equal(openingWords(path, content), undefined, content);
  nothing("a.go", "// Copyright 2014 Someone. All rights reserved.\n// Use of this source code is governed by a MIT style\n// license.\n\npackage gin\n");
  nothing("a.c", "/*\n  Copyright (c) 2009 Someone\n\n  Permission is hereby granted, free of charge, to any person.\n*/\n#include <a.h>\n");
  nothing("Cell.swift", "//\n//  Cell.swift\n//  Kingfisher\n//\n//  Created by Someone on 2021/03/15.\n//\n//  Copyright (c) 2021 Someone\n//\nimport UIKit\n");
  nothing("a.php", "<?php\n/**\n * Slim Framework (https://slimframework.com)\n *\n * @license https://github.com/slimphp/Slim (MIT License)\n */\n");
  nothing("a.ts", "// @ts-nocheck\n// TODO: Fix this when we turn strict mode on.\nimport x from 'y';\n");
  nothing("a.ts", "/* eslint-disable no-console */\n// eslint-disable-next-line x\n/// <reference lib=\"dom\" />\nimport x from 'y';\n");
  nothing("a.rb", "# frozen_string_literal: true\n\nrequire 'x'\n");
  nothing("a.js", "// import { old } from './old.js';\n// const x = old();\nimport y from 'y';\n");
  nothing("a.js", "// =====================\nimport y from 'y';\n");
  nothing("a.js", "import y from 'y';\n\n// Only about the next line.\nconst z = 1;\n");
  nothing("a.c", "#include <stdio.h>\n#define X 1\n");
  nothing("a.cs", "#if NET4X\nusing System;\n#endif\n");
  nothing("a.json", '{ "a": "// not a comment" }');
  nothing(".env", "# The password of the shop is on the note.\nX=1\n");
  // The licence is skipped, and what comes after it still counts.
  assert.equal(openingWords("a.js", "/*! MIT License © Someone */\n\n// Opens the shop in the morning.\nimport x from 'y';\n"), "Opens the shop in the morning.");
});

test("a comment on the main class or function counts for a file that opens with none", async () => {
  const map = await mapOf({
    "Gson.java": "/* Copyright 2008 Google */\npackage a;\n\nimport b.C;\n\n/**\n * This is the main class for using {@link Gson}. It <b>turns</b> objects into text.\n *\n * @author Someone\n */\n@Fancy\npublic final class Gson {\n  void toJson() {}\n}\n",
    "Cache.cs": "using System;\nnamespace A {\n  /// <summary>\n  /// Remembers what was asked before.\n  /// </summary>\n  public class Cache { }\n}\n",
    "app.py": 'import os\n\nclass App(Base):\n    """The flask object starts everything. It does more."""\n\n    def run(self):\n        """Runs it."""\n',
    "app.ts": "import a from 'a';\n\n// The cache is passed in by the server, so it can be cleared.\nexport function createApp() {}\n",
    "geo.ts": "import a from 'a';\n\n/** The distance between two points in kilometres. */\nexport function haversine() {}\n",
    "two.js": "import a from 'a';\n\n// Adds one.\nexport function add() {}\n\n// Takes one away.\nexport function take() {}\n",
  });
  const about = Object.fromEntries(map.files.map((f) => [f.path, f.about]));
  assert.deepEqual(about, { "Gson.java": "This is the main class for using Gson.", "Cache.cs": "Remembers what was asked before.", "app.py": "The flask object starts everything.", "app.ts": undefined, "geo.ts": "The distance between two points in kilometres.", "two.js": undefined });
});

test("the author's words are short, plain and without keys, whatever a project puts there", () => {
  const long = openingWords("a.js", `// ${"word ".repeat(400)}\nx();\n`)!;
  assert.ok(long.length <= 160 && long.endsWith("…"), long);
  assert.ok(!openingWords("a.js", "// Use the key sk_live_abcdefghijklmnop1234 to pay for things.\nx();\n")!.includes("sk_live_abcdefghijklmnop1234"));
  const started = performance.now();
  for (const nasty of ["/*".repeat(200_000), "// " + " ".repeat(300_000), "#".repeat(300_000), '"""'.repeat(100_000), "<title>".repeat(60_000), "/**\n" + " * <a <a ".repeat(60_000), "`".repeat(300_000), "{@link ".repeat(60_000)]) {
    for (const path of ["a.js", "a.py", "a.html", "a.md", "a.cs"]) openingWords(path, nasty);
  }
  assert.ok(performance.now() - started < 1500, `${Math.round(performance.now() - started)} ms`);
});

test("files that every project has are explained by their name", async () => {
  const is = await purposes({
    "README.md": "# Shop", "docs/README.md": "# Docs", "LICENSE": "MIT", "package.json": "{}", "tsconfig.json": "{}", ".gitignore": "x", "Dockerfile": "FROM x", "go.mod": "module x",
    "requirements.txt": "flask", ".env.example": "KEY=", "next.config.ts": "export default {}", "CHANGELOG.md": "# 1.0", ".github/workflows/test.yml": "on: push", "Makefile": "all:", ".oxlintrc.json": "{}",
  });
  assert.match(is["README.md"], /^Introduces the project/);
  assert.match(is["docs/README.md"], /^Introduces this folder/);
  assert.match(is["LICENSE"], /licence/i);
  assert.match(is["package.json"], /outside packages/);
  assert.match(is["tsconfig.json"], /TypeScript/);
  assert.match(is[".gitignore"], /git/);
  assert.match(is["Dockerfile"], /Docker/);
  assert.match(is["go.mod"], /outside packages/);
  assert.match(is["requirements.txt"], /outside packages/);
  assert.match(is[".env.example"], /without the real/);
  assert.match(is["next.config.ts"], /^Settings for Next\.js/);
  assert.match(is[".oxlintrc.json"], /^Settings for Oxlint/);
  assert.match(is["CHANGELOG.md"], /changed/);
  assert.match(is[".github/workflows/test.yml"], /GitHub/);
  assert.match(is["Makefile"], /commands/i);
});

test("other files are explained by where they are, what's inside and what they lead to", async () => {
  const is = await purposes({
    "src/index.js": 'import { openShop } from "./shop.js";\nopenShop();\n',
    "src/shop.js": 'import { addToCart, emptyCart } from "./cart.js";\nexport function openShop() { addToCart(); emptyCart(); }\n',
    "src/cart.js": "export function addToCart() {}\nexport function emptyCart() {}\nexport function parseURL() {}\nexport function getGitHubUser() {}\n",
    "src/cart.css": ".cart {}\n",
    "src/types.ts": "export interface CartItem {}\nexport type Price = number;\n",
    "src/session.py": "class UserSession:\n    def open(self): pass\n    def close(self): pass\n    def _secret(self): pass\n",
    "src/components/price-tag.tsx": "export function PriceTag() { return <b>1</b>; }\n",
    "src/components/use-basket.ts": "export function useBasket() {}\n",
    "tests/cart.test.js": 'import { addToCart } from "../src/cart.js";\naddToCart();\n',
    "tests/data/one.json": "{}",
    "app/page.tsx": "export default function Page() { return <p />; }\n",
    "app/layout.tsx": "export default function Layout() { return <p />; }\n",
    "app/(shop)/orders/[id]/page.tsx": "export default function Page() { return <p />; }\n",
    "app/api/ask/route.ts": "export async function POST() {}\n",
    "db/migrations/001_add_users.sql": "CREATE TABLE users (id int);\n",
    "images/logo.png": "",
    "guide.html": '<title>How to bake</title><img src="images/logo.png">',
    "docs/start.md": "# Getting started\n",
    "locales/fr.json": "{}",
  });
  assert.equal(is["src/index.js"], "Where the program starts. It leads to shop.js.");
  assert.equal(is["src/shop.js"], "What it does: open shop.");
  assert.equal(is["src/cart.js"], "What it does: add to cart, empty cart, parse URL and get GitHub user.");
  assert.equal(is["src/cart.css"], "How cart.js looks: its colours, sizes and layout.");
  assert.equal(is["src/types.ts"], "Describes what the data looks like: cart item and price.");
  assert.equal(is["src/session.py"], "The code for user session. It can open and close.");
  assert.equal(is["src/components/price-tag.tsx"], "Draws a part of the screen: price tag.");
  assert.equal(is["src/components/use-basket.ts"], 'A React helper (a "hook") for: basket.');
  assert.equal(is["tests/cart.test.js"], "Checks that cart.js works.");
  assert.equal(is["tests/data/one.json"], "Sample data for the tests.");
  assert.equal(is["app/page.tsx"], "The home page.");
  assert.equal(is["app/layout.tsx"], "The frame around every page.");
  assert.equal(is["app/(shop)/orders/[id]/page.tsx"], "The page at /orders/[id].");
  assert.equal(is["app/api/ask/route.ts"], "Answers requests to /api/ask.");
  assert.equal(is["db/migrations/001_add_users.sql"], "One step in building the database: add users.");
  assert.equal(is["images/logo.png"], "A picture, shown by guide.html.");
  assert.equal(is["guide.html"], 'The page "How to bake".');
  assert.equal(is["docs/start.md"], 'A document: "Getting started".');
  assert.equal(is["locales/fr.json"], "The app's texts in one language: fr.");
});

test("what real projects do differently still gets a sentence that's true", async () => {
  const is = await purposes({
    // A folder of tests without "test" in their names, and a helper that the tests share.
    "test/retry.ts": 'import { go } from "./server.js";\nexport const x = go;\n',
    "test/server.ts": "export function go() {}\n",
    // Named after nothing in particular, and it only uses one file by chance.
    "pkg/mode.go": "package pkg\nfunc SetMode() {}\n",
    "pkg/bind_example_test.go": "package pkg\nfunc TestBind() { SetMode() }\n",
    "shop/__init__.py": "from .cart import add\n",
    "shop/cart.py": "def add(): pass\ndef total_price(): pass\n",
    "tests/test_shop.py": "from shop import add\n",
    "lib/logger.rb": "module Bakery\n  class Logger\n    def write; end\n  end\nend\n",
    "lib/oven_action.rb": "module Bakery\n  class HeatAction\n    def run; end\n  end\nend\n",
    "src/ErrorHandlerInterface.php": "<?php\ninterface ErrorHandlerInterface {\n  public function handle();\n}\n",
    "ui/radio-group.tsx": 'import * as React from "react";\nconst RadioGroup = React.forwardRef(() => null);\nexport { RadioGroup };\n',
    "src/formats.ts": "export function shortTime() {}\nexport function formatDay() {}\nexport function formatYear() {}\n",
    "views/hello.erb": "<p>Hi</p>",
    ".goreleaser.yaml": "a: 1",
    // Flow's own way of writing types isn't JavaScript, so the parser takes an "if" for a function.
    "src/stack.js": "// flow-typed signature: 1234\n\nclass if {}\n",
    // What a test says about its one function isn't about the file, and a page that tests open isn't a test.
    "tests/test_oven.py": 'def test_heat():\n    """If the door is open, heat() can be called by hand."""\n',
    "tests/pages/bread_test.html": "<p>Hi</p>",
    "docs/next.mdx": "---\ntitle: Moving to Next\n---\n\n## What to expect\n",
  });
  assert.equal(is["test/retry.ts"], "Checks that this works: retry.");
  assert.equal(is["test/server.ts"], "Helps the tests: go.");
  assert.equal(is["pkg/bind_example_test.go"], "Checks that this works: bind example.");
  assert.equal(is["shop/__init__.py"], "The front door of the folder shop. Behind it: cart.py.");
  assert.equal(is["tests/test_shop.py"], "Checks that this works: shop.");
  assert.equal(is["lib/logger.rb"], "The code for logger. It can write.");
  assert.equal(is["lib/oven_action.rb"], "The code for heat action. It can run.");
  assert.equal(is["src/ErrorHandlerInterface.php"], "Describes what every error handler must be able to do.");
  assert.equal(is["ui/radio-group.tsx"], "Draws a part of the screen: radio group.");
  assert.equal(is["src/formats.ts"], "The code for formats. It can format day, format year and 1 more.");
  assert.equal(is["views/hello.erb"], "A template for a page: hello.");
  assert.equal(is[".goreleaser.yaml"], "Settings: goreleaser.");
  assert.equal(is["src/stack.js"], "Judging by its name, it's about: stack.");
  assert.equal(is["tests/test_oven.py"], "Checks that this works: oven.");
  assert.equal(is["tests/pages/bread_test.html"], "Sample data for the tests.");
  assert.equal(is["docs/next.mdx"], 'A document: "Moving to Next".');
});

test("the guide starts with the top folder and the project's own code, not with its tests", async () => {
  const project: Record<string, string> = { "README.md": "# Hi", "package.json": "{}\n".repeat(50) };
  for (const [folder, files] of [["tests", 30], ["docs", 25], ["cart", 12], ["checkout", 20], ["examples", 14]] as const) {
    for (let i = 0; i < files; i++) project[`${folder}/file${i}.ts`] = "export const x = 1;\n";
  }
  const folders = foldersToRead(await mapOf(project));
  assert.deepEqual(folders.map((f) => f.path), ["(root)", "checkout", "cart", "tests", "docs", "examples"]);
  assert.equal(folders[0].files[0].path, "README.md", "the readme comes first, also when nothing leads to it");
  assert.equal(folders.reduce((sum, f) => sum + f.files.length, 0), Object.keys(project).length);
});

test("the AI is asked about the files of one folder, never about secrets or pictures", async () => {
  const map = await mapOf({ ".env": "KEY=1", "README.md": "# Hi", "logo.png": "", "shop/a.ts": "export const a = 1;", "shop/b.ts": 'import "./a";', "shop/deep/c.ts": "", "shop/.env.local": "KEY=1", "shop/x.png": "", "shopping/d.ts": "" });
  const asked = (folder: string) => filesToExplain(map, folder).map((f) => f.path).sort();
  for (const { path } of map.districts) assert.ok(asked(path).every((p) => map.files.find((f) => f.path === p)!.district === path), path);
  assert.deepEqual(asked("(root)").filter((p) => !p.includes("/")), ["README.md"]);
  assert.deepEqual(asked("shop/deep"), ["shop/deep/c.ts"]);
  assert.deepEqual(asked("nowhere"), []);
  assert.ok(!map.districts.flatMap((d) => asked(d.path)).some((p) => /env|png/.test(p)));
});

test("a comment about one line of code isn't about the file", () => {
  assert.equal(openingWords("a.c", "/* Copyright 2009 Someone */\n\n/* disable warnings about old functions */\n#if X\n#endif\n"), undefined);
  assert.equal(openingWords("a.c", "/* AUTOGENERATED FILE. DO NOT EDIT. */\n\nint x;\n"), undefined);
  assert.equal(openingWords("a.sh", "# Designed to be started from the top folder:\n# bash a.sh --out x\nrun\n"), "Designed to be started from the top folder.");
});

test("every file gets a sentence, and says where it comes from", async () => {
  const project: Record<string, string> = {
    "a.js": "// Opens the shop.\nx();\n", "b.js": "", "c.weird": "?", "d": "x", "e.rb": "puts 1", "f.h": "int x;", "g.toml": "a = 1", "h.pdf": "", "i.woff2": "", "j.txt": "hello", "k/l/__init__.py": "", "constructor": "x", "__proto__.js": "x()", "toString.ts": "",
    ".env": "KEY=1", "src/index.ts": "export {};",
  };
  const map = await mapOf(project);
  const all = purposesOf(map);
  assert.deepEqual([...all.keys()].sort(), map.files.map((f) => f.path).sort());
  for (const [path, { text }] of all) assert.match(text, /^[A-Z].{5,200}[.…]$/, path);
  assert.deepEqual(all.get("a.js"), { text: "Opens the shop.", by: "author" });
  assert.equal(all.get("e.rb")!.by, "map");
});
