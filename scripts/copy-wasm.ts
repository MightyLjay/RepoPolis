// Copies tree-sitter's files into public/ so the browser can load them when mapping a folder.
// Runs by itself before "npm run dev" and "npm run build".
import { copyFileSync, mkdirSync } from "node:fs";
import { LANGUAGES } from "../lib/languages.ts";

const OUT = "public/tree-sitter";
mkdirSync(OUT, { recursive: true });
copyFileSync("node_modules/web-tree-sitter/tree-sitter.wasm", `${OUT}/tree-sitter.wasm`);
for (const { grammar } of Object.values(LANGUAGES)) {
  if (grammar) copyFileSync(`node_modules/tree-sitter-wasms/out/tree-sitter-${grammar}.wasm`, `${OUT}/tree-sitter-${grammar}.wasm`);
}
