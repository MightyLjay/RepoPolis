// The parser for the server and the terminal: tree-sitter's files come from node_modules.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { grammarFile } from "./languages.ts";
import { createParser } from "./parser.ts";

// A plain path on purpose. Next.js rewrites createRequire() while bundling, which broke the lookup.
const NODE_MODULES = path.join(process.cwd(), "node_modules");

export const nodeParser = createParser({
  engine: path.join(NODE_MODULES, "web-tree-sitter", "tree-sitter.wasm"),
  readGrammar: (name) => readFile(path.join(NODE_MODULES, grammarFile(name))),
});
