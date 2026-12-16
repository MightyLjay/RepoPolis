// The parser for the server and the terminal: tree-sitter's files come from node_modules.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { grammarFile } from "./languages.ts";
import { createParser, type Engine } from "./parser.ts";

// Plain paths on purpose. Next.js rewrites import() and require() while bundling, which breaks the lookup.
// next.config.mjs lists these files, so they're there on Vercel as well.
const NODE_MODULES = path.join(process.cwd(), "node_modules");
const ENGINE = path.join(NODE_MODULES, "web-tree-sitter");

export const nodeParser = createParser({
  async start() {
    const load = process.getBuiltinModule("node:module").createRequire(path.join(ENGINE, "x.js"));
    const file = path.join(ENGINE, "tree-sitter.cjs");
    delete load.cache[file]; // Node remembers what it loaded. After a crash we need a new copy.
    const { Parser, Language, Query } = load(file) as Engine;
    await Parser.init({ locateFile: () => path.join(ENGINE, "tree-sitter.wasm") });
    return { Parser, Language, Query };
  },
  readGrammar: (name) => readFile(path.join(NODE_MODULES, grammarFile(name))),
});
