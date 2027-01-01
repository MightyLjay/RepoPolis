// Well-known projects that are built from many packages, such as React, Angular and Babel.
import assert from "node:assert/strict";
import { test } from "node:test";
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
});
