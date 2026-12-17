import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Language, Parser } from "web-tree-sitter";
import { repairGrammar } from "../lib/grammar-fixes.ts";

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
