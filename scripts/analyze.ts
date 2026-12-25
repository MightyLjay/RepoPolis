// Map a repo from the terminal and save the result to maps/<name>.json
//
//   npm run analyze -- https://github.com/sindresorhus/ky
//   npm run analyze -- pallets/flask
//   npm run analyze -- --dir ../my-own-project
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { buildRepoMap } from "../lib/analyze.ts";
import { parseGitHubUrl } from "../lib/github.ts";
import { readLocalFolder } from "../lib/local.ts";
import { mapGitHubRepo } from "../lib/map-github.ts";
import { nodeParser } from "../lib/parser-node.ts";
import type { RepoMap } from "../lib/types.ts";

async function main() {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.log("Usage: npm run analyze -- <github url or owner/repo>   |   npm run analyze -- --dir <folder>");
    process.exit(1);
  }

  const started = Date.now();
  let map: RepoMap;
  let unread: string[] = [];
  if (args[0] === "--dir") {
    const dir = resolve(args[1] ?? ".");
    const { unread: notRead, ...folder } = await readLocalFolder(dir);
    unread = notRead;
    map = await buildRepoMap({ repo: { source: "local", name: basename(dir), ref: "local" }, ...folder }, nodeParser);
  } else {
    const ref = parseGitHubUrl(args[0]);
    console.log(`Downloading ${ref.owner}/${ref.name}…`);
    ({ map } = await mapGitHubRepo(ref));
  }

  mkdirSync("maps", { recursive: true });
  const out = `maps/${map.repo.owner ? `${map.repo.owner}-` : ""}${map.repo.name}.json`;
  writeFileSync(out, JSON.stringify(map, null, 2));

  const s = map.stats;
  console.log(`\n${map.repo.owner ? `${map.repo.owner}/` : ""}${map.repo.name}  (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  console.log(`  ${s.files} files, ${s.lines.toLocaleString()} lines, ${map.districts.length} districts, ${s.edges} roads`);
  const roads = (type: string) => map.edges.filter((e) => e.type === type).length;
  console.log(`  roads: ${roads("import")} imports, ${roads("link")} page links, ${roads("media")} to media   estimated: ${map.edges.filter((e) => e.estimated).length}`);
  console.log(`  read with tree-sitter: ${s.parsedFiles}   estimated with regex: ${s.estimatedFiles}   skipped: ${s.skippedFiles}`);
  if (s.parserNote) console.log(`  note: ${s.parserNote}`);
  if (unread.length) console.log(`  couldn't read ${unread.length} file${unread.length === 1 ? "" : "s"}: ${unread.slice(0, 5).join(", ")}${unread.length > 5 ? ", …" : ""}`);
  console.log("\n  Biggest districts:");
  for (const d of map.districts.slice(0, 8)) console.log(`    ${d.path.padEnd(32)} ${String(d.files).padStart(5)} files`);
  console.log("\n  Busiest files:");
  for (const f of [...map.files].sort((a, b) => b.importedBy - a.importedBy).slice(0, 5)) {
    if (f.importedBy) console.log(`    ${f.path.padEnd(48)} used by ${f.importedBy}`);
  }
  console.log(`\nSaved ${out}`);
}

main().catch((err) => {
  console.error(`\n${(err as Error).message}`);
  process.exit(1);
});
