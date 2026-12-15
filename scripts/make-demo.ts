// Maps RepoAtlas's own code for the city on the start page. Runs by itself before "npm run dev" and
// "npm run build", so the demo is always up to date and the page doesn't have to wait for GitHub.
import { mkdirSync, writeFileSync } from "node:fs";
import { buildRepoMap } from "../lib/analyze.ts";
import { readLocalFolder } from "../lib/local.ts";
import { nodeParser } from "../lib/parser-node.ts";

const PARTS = /^(app|components|lib|scripts|tests|docs)\/|^[^/.][^/]*$/; // skips hidden files such as .env

async function main() {
  const { files } = readLocalFolder(".");
  const map = await buildRepoMap(
    { repo: { source: "local", name: "RepoAtlas", ref: "" }, files: files.filter((f) => PARTS.test(f.path) && f.path !== "next-env.d.ts"), skipped: 0, truncated: false },
    nodeParser,
  );
  mkdirSync("public", { recursive: true });
  writeFileSync("public/demo-map.json", JSON.stringify(map));
  console.log(`Start page demo: ${map.stats.files} files, ${map.stats.edges} roads.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
