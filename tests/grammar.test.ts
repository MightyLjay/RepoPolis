import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Language, Parser, Query } from "web-tree-sitter";
import { repairGrammar } from "../lib/grammar-fixes.ts";
import { grammarFile } from "../lib/languages.ts";
import { createParser } from "../lib/parser.ts";

const SWIFT = "node_modules/@repomix/tree-sitter-wasms/out/tree-sitter-swift.wasm";
const CODE = 'func a() {\n  let started = expectation(description: "\\(#function) started")\n  #if DEBUG\n  print(#file)\n  #endif\n}\n';

/** How many errors each of four parses in a row finds. */
async function errorsInARow(bytes: Uint8Array): Promise<number[]> {
  await Parser.init();
  const parser = new Parser();
  parser.setLanguage(await Language.load(bytes));
  return [1, 2, 3, 4].map(() => {
    const tree = parser.parse(CODE)!;
    const errors = tree.rootNode.descendantsOfType("ERROR").length;
    tree.delete();
    return errors;
  });
}

test("the Swift grammar is repaired once, and only where the old bytes are", async () => {
  const bytes = new Uint8Array(await readFile(SWIFT));
  assert.equal(repairGrammar("swift", bytes), 2, "if this is 0, the grammar may be fixed upstream: check, then drop the repair");
  assert.equal(repairGrammar("swift", bytes), 0, "already repaired");
  assert.equal(repairGrammar("typescript", new Uint8Array(await readFile(SWIFT))), 0, "only Swift is changed");
});

test("the repaired Swift grammar reads a file the same every time, not only the first time", async () => {
  const original = new Uint8Array(await readFile(SWIFT));
  const repaired = original.slice();
  repairGrammar("swift", repaired);
  assert.deepEqual(await errorsInARow(repaired), [0, 0, 0, 0]);
  // The reason for the repair: as it comes, only the first parse is right.
  assert.ok((await errorsInARow(original)).slice(1).every((n) => n > 0));
});

test("what a folder needs is loaded all at once, not one language after the other", async (t) => {
  const shared = globalThis as { treeSitter?: unknown };
  const real = shared.treeSitter;
  shared.treeSitter = undefined;
  t.after(() => void (shared.treeSitter = real));
  t.mock.method(console, "warn", () => {});
  let offline = true;
  let loading = 0, most = 0;
  const asked: string[] = [];
  const parser = createParser({
    async start() {
      if (offline) throw new Error("no internet");
      await Parser.init();
      return { Parser, Language, Query };
    },
    async readGrammar(name) {
      asked.push(name);
      most = Math.max(most, ++loading);
      await new Promise((done) => setTimeout(done, 50)); // the way over the internet
      loading--;
      return new Uint8Array(await readFile(`node_modules/${grammarFile(name)}`));
    },
  });
  parser.prepare([]);
  await new Promise((done) => setTimeout(done, 10));
  offline = false; // the thread that waits for a folder can start a moment too early

  parser.prepare(["typescript", "html", "python", "media", "other"]);
  const read = async (language: string, code: string) => {
    const { parsedBy, imports } = await parser.read(language, code);
    return [parsedBy, ...imports];
  };
  assert.deepEqual(await read("typescript", 'import a from "./a";'), ["tree-sitter", "./a"]);
  assert.deepEqual(await read("python", "import os"), ["tree-sitter", "os"]);
  assert.deepEqual(await read("html", '<script>import("./b.js")</script><style>p { color: red }</style>'), ["tree-sitter", "./b.js"]);
  assert.equal(most, 5, "typescript, html and python, and the css and javascript inside a page");
  assert.equal(asked.length, 5, "and each only once");
  assert.equal(parser.note(), undefined);
});
