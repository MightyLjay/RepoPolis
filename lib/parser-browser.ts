// The parser for picked folders: it runs in the visitor's browser, so their code stays there.
// scripts/copy-wasm.ts puts these files in public/tree-sitter before the site starts.
import { createParser } from "./parser.ts";

const FOLDER = `${self.location.origin}/tree-sitter`;

export const browserParser = createParser({
  engine: `${FOLDER}/tree-sitter.wasm`,
  async readGrammar(name) {
    const res = await fetch(`${FOLDER}/tree-sitter-${name}.wasm`);
    if (!res.ok) throw new Error(`${res.status} while loading the ${name} grammar`);
    return new Uint8Array(await res.arrayBuffer());
  },
});
