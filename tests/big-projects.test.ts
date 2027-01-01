// Well-known projects that are built from many packages, such as React, Angular and Babel.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isSupporting, LIMITS } from "../lib/files.ts";
import { chooseFiles } from "../lib/folders.ts";
import { answerBySearch, highlightsTour, suggestQuestions } from "../lib/local-answer.ts";
import { nodeParser } from "../lib/parser-node.ts";
import { mapOf, roadsFrom } from "./helpers.ts";

type Files = Parameters<typeof mapOf>[0];
const stop = async (title: string, files: Files, name = "shop") => {
  const map = await mapOf(files);
  return highlightsTour({ ...map, repo: { ...map.repo, name } }).stops.find((s) => s.title === title);
};
const many = (n: number, file: (i: number) => [string, string]) => Object.fromEntries(Array.from({ length: n }, (_, i) => file(i)));
const pieces = async (path: string, code: string) => ((await mapOf({ [path]: code })).files[0].symbols ?? []).map((s) => s.name);

test("an import leads to the usual file of a package, and not to the one for a special place", async () => {
  const react = (exports: object) => ({ "app/a.js": 'import React from "react";\nimport { jsx } from "react/jsx-runtime";\n', "react/package.json": JSON.stringify({ name: "react", main: "index.js", exports }), "react/index.js": "", "react/react.react-server.js": "", "react/jsx-runtime.js": "", "react/jsx-runtime.bun.js": "", "react/worker.js": "" });
  const jsx = { bun: "./jsx-runtime.bun.js", default: "./jsx-runtime.js" };
  assert.deepEqual(await roadsFrom("app/a.js", react({ ".": { "react-server": "./react.react-server.js", default: "./index.js" }, "./jsx-runtime": jsx })), ["react/index.js", "react/jsx-runtime.js"]);
  assert.deepEqual(await roadsFrom("app/a.js", react({ ".": { browser: { worker: "./worker.js", import: "./react.react-server.js" }, node: { import: "./index.js" } }, "./jsx-runtime": jsx })), ["react/index.js", "react/jsx-runtime.js"]);
  // Without another file, the special one is better than none.
  assert.deepEqual(await roadsFrom("app/a.js", react({ ".": { "react-server": "./react.react-server.js" }, "./jsx-runtime": jsx })), ["react/jsx-runtime.js", "react/react.react-server.js"]);
  const own = { "package.json": '{ "name": "kit", "imports": { "#now": { "deno": "./src/now.deno.js", "default": "./src/now.js" } } }', "src/a.js": 'import now from "#now";\n', "src/now.js": "", "src/now.deno.js": "" };
  assert.deepEqual(await roadsFrom("src/a.js", own), ["src/now.js"]);
});

test("the functions in JavaScript with types for Flow are found, as in React itself", async () => {
  const code = `/**
 * @flow strict
 */
import type {Node} from './types';

export opaque type Id = string;

function subscribe<T>(
  store: (() => void) => () => void,
  read: () => T,
): T {
  const at: ?Node = null;
  if (at) {
    return read();
  }
  return (store: any);
}

export function useStore(size: number): Array<mixed> {
  while (size) {
    size--;
  }
  return [];
}

class Store {
  +items: {|+id: Id|};
  load(): void {}
}
`;
  const found = await pieces("src/ReactStore.js", code);
  for (const name of ["subscribe", "useStore", "Store", "load"]) assert.ok(found.includes(name), `${name} is missing in ${found}`);
  assert.ok(!found.some((name) => /^(if|while)$/.test(name)), found.join());
  assert.deepEqual(await roadsFrom("a.js", { "a.js": "// @flow\nimport type {A} from './b';\nconst c = require('./c');\n", "b.js": "", "c.js": "" }), ["b.js", "c.js"]);
});

test("what steers a program isn't a function, unless someone really called one that", async () => {
  // Without a word about Flow. The reader trips over the types, and then "if (…) { … }" looks like a method.
  const found = await pieces("src/list.js", "export default class List {\n  size: ?number = (null: any);\n  show(at: ?{| x: number |}) {\n    if (at) {\n      draw(at);\n    }\n    switch (at) {\n    }\n  }\n}\n");
  assert.ok(!found.some((name) => /^(if|switch)$/.test(name)), found.join());
  assert.ok((await pieces("src/later.js", "export class Later {\n  then(f) {\n    return f();\n  }\n  catch(f) {\n    return f();\n  }\n}\n")).includes("catch"));
});

test("reading a file for Flow stays quick, whatever is in it", async () => {
  const times = [];
  for (const piece of ["((", "((a, ", "(() => a", "(((a) => b) =>", "// @flo\n", "* \t"]) {
    const code = `// @flow\n${piece.repeat(Math.ceil(60_000 / piece.length))}\n`, start = performance.now();
    await nodeParser.read("javascript", code, true);
    times.push(performance.now() - start);
  }
  assert.ok(Math.max(...times) < 1500, times.map(Math.round).join());
});

test("the first tour starts at the package that the project is about", async () => {
  const pack = (name: string, code = "") => ({ [`packages/${name}/package.json`]: `{ "name": "@shop/${name}", "main": "src/index.js" }`, [`packages/${name}/src/index.js`]: `${code}export const ${name.replace(/\W/g, "")} = () => 1;\n` });
  const babel = {
    ...pack("shop-core", 'import "@shop/shop-types";\n'), ...pack("shop-parser", 'import "@shop/shop-types";\n'), ...pack("shop-types"),
    ...many(6, (i) => [`packages/shop-parser/test/p${i}.test.js`, `import "@shop/shop-parser";\ntest("p${i}", () => {});\n`]),
    ...many(4, (i) => [`packages/shop-core/test/c${i}.test.js`, `import "@shop/shop-core";\ntest("c${i}", () => {});\n`]),
  };
  assert.equal((await stop("The front door", babel))?.path, "packages/shop-core/src/index.js");
  // Angular tries out all of its packages together in "integration".
  const angular = { ...pack("core"), ...pack("forms", 'import "@shop/core";\n'), "integration/tiny/index.js": 'import "@shop/core";\nimport "@shop/forms";\nimport "./more.js";\n', "integration/tiny/more.js": "export const more = 1;\n" };
  assert.match((await stop("The front door", angular))!.path, /^packages\//);
});

test("settings aren't where a project starts", async () => {
  const laravel = { "config/app.php": "<?php\nreturn ['name' => env('NAME')];\n", "src/Support/App.php": "<?php\nnamespace Shop\\Support;\nclass App { function open() { return 1; } }\n", "src/Support/Str.php": "<?php\nnamespace Shop\\Support;\nclass Str { function of() { return 1; } }\n" };
  assert.equal((await stop("The front door", laravel))?.path, "src/Support/App.php");
  assert.equal((await stop("The front door", { "config/app.js": "module.exports = { port: 1 };\n", "README.md": "# Shop\n" }))?.path, "config/app.js", "unless there's nothing else");
});

test("a project doesn't lean on what only its tests use", async () => {
  const files: Files = {
    "src/index.js": 'import "./cart.js";\nimport "./price.js";\n', "src/cart.js": 'import "./price.js";\nexport const cart = () => 1;\n', "src/price.js": "export const price = () => 1;\n", "lib/try-out.js": "export const tryOut = () => 1;\n",
    ...many(8, (i) => [`src/part${i}.test.js`, `import "../lib/try-out.js";\ntest("part ${i}", () => {});\n`]),
  };
  assert.equal((await stop("The power station", files))?.path, "src/price.js");
  const onlyTests = { "lib/try-out.js": files["lib/try-out.js"], ...many(3, (i) => [`src/part${i}.test.js`, files["src/part0.test.js"]]) };
  assert.equal((await stop("The power station", { ...onlyTests, "src/index.js": "export const one = () => 1;\n", "src/two.js": "export const two = () => 2;\n" }))?.path, "lib/try-out.js");
});

test("what a test is tried on isn't the biggest test", async () => {
  const sample = Array.from({ length: 90 }, (_, i) => `export const line${i} = ${i};`).join("\n");
  const files = { "src/index.js": "export const make = () => 1;\n", "test/compliance/test_cases/many.js": sample, "test/make.spec.js": 'import { make } from "../src/index.js";\ntest("make", () => make());\n', ...many(4, (i) => [`test/more${i}.spec.js`, `test("more ${i}", () => {});\n`]) };
  assert.equal((await stop("The inspector", files))?.path, "test/make.spec.js");
});

test("email and mail are one word in a question, but a check for an address sends nothing", async () => {
  const laravel = {
    "src/Mail/Mailer.php": "<?php\nclass Mailer { function send() { return 1; } function sendNow() { return 1; } }\n",
    "src/Auth/VerifyEmail.php": "<?php\nclass VerifyEmail { function check() { return 1; } }\n",
    "src/Cart.php": "<?php\nclass Cart { function add() { return 1; } }\n",
  };
  for (const question of ["How are emails sent?", "How is mail sent?"]) assert.equal(answerBySearch(await mapOf(laravel), question).stops[0].path, "src/Mail/Mailer.php", question);
  const fillers = many(12, (i) => [`src/part${i}.js`, `export const draw${i} = () => ${i};\n`]);
  const asks = "How are emails sent?", suggests = async (files: Files) => suggestQuestions(await mapOf({ ...files, ...fillers })).includes(asks);
  assert.ok(await suggests({ "src/mailer.js": "export function sendMail() {}\nexport function makeMail() {}\n" }));
  assert.ok(!(await suggests({ "src/validation/email.js": "export function email(text) { return /@/.test(text); }\n" })));
  assert.ok(!(await suggests({ "config/mail.php": "<?php\nfunction mail_settings() { return []; }\n" })), "only settings for it");
});

test("a note for whoever reads the code with a tool isn't what its author says about it", async () => {
  const about = async (note: string) => (await mapOf({ "index.ts": `// ${note}\n\nexport * from './public_api';\n`, "public_api.ts": "export const a = 1;\n" })).files.find((f) => f.path === "index.ts")!.about;
  assert.equal(await about("This file is not used to build this module. It is only used during editing."), undefined);
  assert.equal(await about("LLM/AI Agent: documentation is available in llm-docs."), undefined);
  assert.match((await about("This file passes on everything that other packages may use."))!, /^This file passes on/);
  // Redux Toolkit says this about one line with an import, and tRPC puts a warning on top.
  assert.equal(await about("This must remain here so that the build script does not have to import this into each file."), undefined);
  assert.equal(await about("DO NOT IMPORT FROM THIS FILE."), undefined);
  assert.match((await about("This must be the first code that runs in the shop."))!, /^This must be the first code/);
});

test("a project that's too big for one map keeps its readme and the files that name its packages", () => {
  const names = ["README.md", "package.json", "tsconfig.json", "crates/core/Cargo.toml", "packages/next/package.json", "packages/next/readme.md"];
  // VS Code has 25 files at the top that are bigger than its readme. Every folder only keeps its biggest.
  const files = [
    ...names.map((path) => ({ path, size: 50 })),
    ...["", "crates/core/", "packages/next/"].flatMap((folder) => Array.from({ length: 30 }, (_, i) => ({ path: `${folder}big${i}.js`, size: 9000 }))),
    ...Array.from({ length: LIMITS.maxFiles / 2 }, (_, i) => [`src/part${i}/one.js`, `src/part${i}/two.js`, `test/fixtures/app${i}/package.json`].map((path) => ({ path, size: 800 }))).flat(),
  ];
  const { files: kept, tooMany } = chooseFiles(files, true), paths = new Set(kept.map((f) => f.path));
  assert.ok(tooMany > 1000);
  assert.deepEqual(names.filter((path) => !paths.has(path)), []);
  assert.ok(![...paths].some((path) => path.startsWith("test/fixtures/")), "a sample's own package.json says nothing about the project");
});

test("when a project doesn't fit, its texts and data leave before its code does", () => {
  // As in Medusa: thousands of folders that hold one page of its handbook or one file with data, and folders with a lot of code.
  const code = Array.from({ length: LIMITS.maxFiles - 50 }, (_, i) => `packages/shop/src/part${i % 90}/file${i}.ts`);
  const data = Array.from({ length: LIMITS.maxFiles }, (_, i) => `www/reference/part${i}/${["data.json", "page.mdx", "names.csv"][i % 3]}`);
  const tests = Array.from({ length: 200 }, (_, i) => `packages/shop/src/part${i % 90}/__tests__/file${i}.spec.ts`);
  const few = ["README.md", "settings.json", "packages/shop/package.json", "packages/shop/src/part1/README.md"];
  const { files, tooMany } = chooseFiles([...tests, ...data, ...code, ...few].map((path) => ({ path, size: path.endsWith("ts") ? 800 : 9000 })), true), kept = new Set(files.map((f) => f.path));
  assert.deepEqual([...code, ...few].filter((path) => !kept.has(path)), []);
  // What's left goes to the data, and only then to tests.
  assert.equal(data.filter((path) => kept.has(path)).length, 46);
  assert.equal(tooMany, data.length - 46 + tests.length);
});

test("a project that fits keeps its texts and data, and so does a book", () => {
  const paths = [...Array.from({ length: 900 }, (_, i) => `book/chapter${i}/page.md`), ...Array.from({ length: 900 }, (_, i) => `data/part${i}/list.json`), "src/index.ts"];
  assert.equal(chooseFiles(paths.map((path) => ({ path, size: 100 })), true).files.length, paths.length);
  const book = Array.from({ length: LIMITS.maxFiles + 10 }, (_, i) => ({ path: `book/chapter${i}/page.md`, size: 100 }));
  assert.equal(chooseFiles(book, true).files.length, LIMITS.maxFiles);
});

test("Next.js starts at the command that people run, and its tour at its own readme", async () => {
  const use = (...paths: string[]) => paths.map((path) => `import "${path}";\n`).join("");
  const files = {
    "crates/next-api/src/app.rs": "mod one;\nmod two;\nmod three;\npub fn app() {}\n", "crates/next-api/src/one.rs": "pub fn one() {}\n", "crates/next-api/src/two.rs": "pub fn two() {}\n", "crates/next-api/src/three.rs": "pub fn three() {}\n",
    "evals/README.md": "# Evals\n", "packages/next/README.md": "# Next.js\n", "packages/next/package.json": '{ "name": "next" }',
    "packages/next/src/bin/next.ts": `${use("../build/index", "../server/serve")}export const next = 1;\n`,
    "packages/next/src/build/index.ts": `${use("../server/serve", "./one", "./two")}export const build = 1;\n`, "packages/next/src/build/one.ts": "export const one = 1;\n", "packages/next/src/build/two.ts": "export const two = 1;\n",
    "packages/next/src/server/serve.ts": "export function serve() {}\n",
    // The readme of a small part, with an example that uses a name of its own.
    "packages/next/src/loaders/README.md": "# Loader\n\n```js\nconst found = new Loader();\n```\n", "packages/next/src/loaders/Loader.ts": "export class Loader {}\n",
  };
  assert.equal((await stop("The front door", files, "next.js"))?.path, "packages/next/src/bin/next.ts");
  assert.equal((await stop("The welcome sign", files, "next.js"))?.path, "packages/next/README.md");
});

test("the tour of a library starts at the package that its examples use, and not at the website about it", async () => {
  const use = (...names: string[]) => names.map((name) => `import { ${name} } from "@trpc/${name}";\n`).join("") + "export const app = 1;\n";
  const pack = (name: string, more = "") => ({ [`packages/${name}/package.json`]: `{ "name": "@trpc/${name}", "main": "src/index.ts" }`, [`packages/${name}/src/index.ts`]: `${more}export { ${name} } from "./${name}";\n`, [`packages/${name}/src/${name}.ts`]: `export function ${name}() {}\n` });
  const site = { "www/src/routes/__root.tsx": 'import { Outlet } from "@tanstack/react-router";\nimport { Top } from "../top";\nexport const Route = () => <><Top /><Outlet /></>;\n', "www/src/top.tsx": "export function Top() {\n  return <h1>Shop</h1>;\n}\n" };
  const packages = { ...pack("query", 'export * from "./links";\nexport * from "./cache";\n'), "packages/query/src/links.ts": "export const links = 1;\n", "packages/query/src/cache.ts": "export const cache = 1;\n", ...pack("server") };
  const examples = many(9, (i) => [`examples/shop${i}/index.ts`, use(...(i < 4 ? ["query", "server"] : ["server"]))]);
  assert.equal((await stop("The front door", { ...site, ...packages, ...examples }, "trpc"))?.path, "packages/server/src/index.ts");
  // Without examples that use the project by its name, the website is the project.
  assert.equal((await stop("The front door", { ...site, ...packages }, "trpc"))?.path, "www/src/routes/__root.tsx");
});

test("without a readme at the top, the tour starts at the one beside the code", async () => {
  const files = { "docs/README.md": "# How to write the docs\n", "examples/shop/README.md": "# Shop\n", "packages/toolkit/README.md": "# Redux Toolkit\n", "packages/toolkit/src/index.ts": 'export * from "./slice";\n', "packages/toolkit/src/slice.ts": "export function slice() {}\n", "packages/codemods/README.md": "# Codemods\n" };
  assert.equal((await stop("The welcome sign", files, "redux-toolkit"))?.path, "packages/toolkit/README.md");
  // The one at the top is always about the whole project.
  assert.equal((await stop("The welcome sign", { ...files, "README.md": "# Redux Toolkit\n" }, "redux-toolkit"))?.path, "README.md");
  assert.equal((await stop("The welcome sign", { "docs/README.md": "# Notes\n", "main.py": "def main():\n    pass\n" }))?.path, "docs/README.md");
});

test("libraries by other people that a C project builds itself aren't its own code", async () => {
  const lib = (name: string) => ({ [`deps/${name}/${name}.h`]: `int ${name}_open(void);\n`, [`deps/${name}/${name}.c`]: `#include "${name}.h"\nint ${name}_open(void) {\n  return 1;\n}\n${"int filler;\n".repeat(200)}` });
  const files = {
    ...lib("hiredis"), ...lib("lua"), "deps/lua/tests/try.c": '#include "../lua.h"\nint main(void) {\n  return lua_open();\n}\n',
    ...many(6, (i) => [`deps/lua/part${i}.c`, '#include "lua.h"\n']),
    "src/server.h": "int serve(void);\n", "src/server.c": '#include "server.h"\n#include "../deps/lua/lua.h"\nint main(void) {\n  return serve();\n}\n', "src/net.c": '#include "server.h"\nint serve(void) {\n  return 1;\n}\n',
  };
  const { stops } = highlightsTour(await mapOf(files));
  assert.deepEqual(stops.filter((s) => s.path.startsWith("deps/")).map((s) => s.path), []);
  assert.ok(stops.some((s) => s.path === "src/server.h"));
  assert.deepEqual(["deps/lua/src/lua.c", "third_party/zlib/zip.c", "3rdparty/png/png.c", "deps/deps.go", "src/deps/own.ts", "src/external/api.ts"].map(isSupporting), [true, true, true, false, false, false]);
});

test("names of functions in C are names, also with brackets around them", async () => {
  const found = await pieces("src/lauxlib.c", `LUALIB_API void (luaL_register) (lua_State *L, const char *name) {
  open(L);
}

STB_API int STB_DECORATE(vsprintf)(char *buf) {
  return 0;
}

static char *copy(const char *text) {
  return 0;
}
`);
  assert.ok(found.includes("luaL_register") && found.includes("copy"), found.join(" | "));
  assert.deepEqual(found.filter((name) => !/^\w+$/.test(name)), []);
  const header = "API int (*Module_Create)(Context *c, const char *name) ATTR;\nAPI int (*Module_Start)(Context *c) ATTR;\nstatic int Module_Init(Context *c) {\n  return 1;\n}\n";
  for (const path of ["src/module.h", "src/module.c"]) assert.deepEqual((await pieces(path, header)).filter((name) => /[(*]/.test(name)), [], path);
});

test("the tallest tower is code, not a description of code or something that a tool made", async () => {
  const long = (start: string, line: string) => `${start}\n${`${line}\n`.repeat(300)}`;
  const files: Files = {
    "src/index.ts": 'import "./editor.ts";\nimport "./fonts.ts";\n', "src/editor.ts": long("export function edit() {}", "edit();"),
    "src/vscode.d.ts": long("export declare function open(): void;", "// more").repeat(3),
    "src/fonts.ts": long("/**\n * This is an autogenerated file by scripts/update-fonts.js\n */\nexport function Inter() {}", "// font").repeat(2),
    "src/colours.ts": long("/* eslint-disable */\n\n// This file has been converted from https://github.com/acme/grammar/blob/main/cuda.json\nexport const cuda = {};", "// colour").repeat(2),
  };
  assert.equal((await stop("The tallest tower", files))?.path, "src/editor.ts");
  const onlyDescribed = { "types/index.d.ts": "export declare const a: number;\n", "types/long.d.ts": long("export declare function open(): void;", "// more") };
  assert.equal((await stop("The tallest tower", onlyDescribed))?.path, "types/long.d.ts", "unless there's nothing else");
});

test("the tallest tower is a piece of the project, and not the settings that every project like it has", async () => {
  const lines = (n: number, line = "  x: 1,") => Array.from({ length: n }, () => line).join("\n");
  const tower = async (files: Record<string, string>) => (await stop("The tallest tower", files));
  const code = { "src/index.js": 'import { add } from "./cart";\nadd();\n', "src/cart.js": `export function add() {\n  return {\n${lines(40)}\n  };\n}\n` };
  const withJest = await tower({ ...code, "package.json": '{ "name": "shop" }', "jest.config.js": `module.exports = {\n${lines(180)}\n};\n` });
  assert.equal(withJest?.path, "src/cart.js");
  assert.match(withJest!.caption, /^The longest piece of code, apart from the settings, with 44 lines\. /);
  // In Create React App the settings for webpack are what the project is about. They don't stand beside its list of packages.
  assert.equal((await tower({ ...code, "package.json": '{ "name": "scripts" }', "config/webpack.config.js": `module.exports = {\n${lines(180)}\n};\n` }))?.path, "config/webpack.config.js");
  const php = { "composer.json": '{ "name": "shop/shop" }', "public/index.php": "<?php\nrequire __DIR__.'/../vendor/autoload.php';\n", "app/Http/Controllers/CartController.php": `<?php\nclass CartController {\n  public function add() {\n${lines(40, "    echo 1;")}\n  }\n}\n`, "config/session.php": `<?php\nreturn [\n${lines(230, "  'a' => 1,")}\n];\n`, "lang/en/validation.php": `<?php\nreturn [\n${lines(180, "  'a' => 'b',")}\n];\n` };
  const inLaravel = await tower(php);
  assert.equal(inLaravel?.path, "app/Http/Controllers/CartController.php");
  assert.match(inLaravel!.caption, /^The longest piece of code, apart from the settings and the texts, with /);
});

test("sending messages through Redis isn't caching, and a media query asks no database", async () => {
  const cacheEntry = "export interface CacheEntry {\n  key: string;\n}\n", redis = (name: string) => `export class ${name}Redis {\n  connect() {}\n  listen() {}\n}\n`;
  const project = {
    "src/interfaces/cache-entry.ts": cacheEntry, "src/server/server-redis.ts": redis("Server"), "src/client/client-redis.ts": redis("Client"), "src/events/redis.events.ts": redis("Events"), "src/context/redis.context.ts": redis("Context"),
    "src/errors/bad-order.error.ts": "export class BadOrderError extends Error {}\n", "src/errors/no-stock.error.ts": "export class NoStockError extends Error {}\n",
    "src/auth/login.ts": "export function login() {}\n", "src/auth/auth.guard.ts": "export class AuthGuard {}\n", "src/auth/session.ts": "export class AuthSession {}\n",
    "src/search/search.ts": "export function search() {}\n", "src/search/search-index.ts": "export class SearchIndex {}\n",
  };
  assert.ok(!suggestQuestions(await mapOf(project)).includes("How does caching work?"));
  assert.ok(suggestQuestions(await mapOf({ "src/cache/cache.ts": "export class Cache {}\n", "src/cache/cache-store.ts": "export class CacheStore {}\n", "src/index.ts": 'export * from "./cache/cache";\n' })).includes("How does caching work?"));

  const hooks = await mapOf({ "lib/use-media-query.ts": "export function useMediaQuery() {}\n", "lib/use-local-storage.ts": "export function useLocalStorage() {}\n", "app/page.tsx": 'import { useMediaQuery } from "../lib/use-media-query";\nexport default function Home() {\n  return <p>{useMediaQuery()}</p>;\n}\n' });
  assert.deepEqual(answerBySearch(hooks, "How is data saved?").stops.map((s) => s.path), ["lib/use-local-storage.ts"]);
  for (const asked of ["Where is the media query?", "What does useMediaQuery do?", "media queries"]) assert.equal(answerBySearch(hooks, asked).stops[0]?.path, "lib/use-media-query.ts", asked);
});
