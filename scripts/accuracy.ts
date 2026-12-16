// Measures how well we read real projects, and prints a table for docs/accuracy.md.
//
//   npm run accuracy                     the standard list
//   npm run accuracy -- owner/repo ...   your own list
//
// "Found" counts imports that point inside the project and lead to a building on the map.
// "Missed" ones point inside the project but lead nowhere. Outside packages aren't counted.
import { buildRepoMap } from "../lib/analyze.ts";
import { parseGitHubUrl } from "../lib/github.ts";
import { languageOf } from "../lib/languages.ts";
import { mapGitHubRepo } from "../lib/map-github.ts";
import { nodeParser } from "../lib/parser-node.ts";
import { Resolver } from "../lib/resolve.ts";

const STANDARD = [
  "sindresorhus/ky", "shadcn-ui/taxonomy", "withastro/starlight", "pallets/flask", "gin-gonic/gin", "google/gson",
  "square/okio", "sharkdp/fd", "sinatra/sinatra", "DaveGamble/cJSON", "fmtlib/fmt", "slimphp/Slim", "DapperLib/Dapper",
  "onevcat/Kingfisher", "felangel/bloc",
];

async function main() {
  const repos = process.argv.slice(2).length ? process.argv.slice(2) : STANDARD;
  console.log("| Repo | Main language | Files | Exact | Estimated | Roads | Imports found | Missed | Time |");
  console.log("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const name of repos) {
    const { map, repo } = await mapGitHubRepo(parseGitHubUrl(name));
    // Build once more so the time is about reading code, not about the download.
    const started = performance.now();
    await buildRepoMap({ repo: map.repo, files: repo.files, skipped: 0, truncated: false }, nodeParser);
    const ms = Math.round(performance.now() - started);

    const resolver = new Resolver(repo.files);
    let found = 0;
    let missed = 0;
    for (const file of map.files) {
      for (const spec of file.imports) {
        const target = resolver.resolve(languageOf(file.path), spec, file.path);
        if (!target) missed++;
        else if (target.kind !== "external") found++;
      }
    }
    const main = Object.keys(map.stats.languages).find((l) => !["markdown", "json", "yaml", "text", "image", "other"].includes(l)) ?? "";
    const estimated = map.edges.filter((e) => e.estimated).length;
    const share = found + missed ? `${Math.floor((100 * found) / (found + missed))}%` : "none";
    console.log(`| ${name} | ${main} | ${map.stats.files} | ${map.stats.parsedFiles} | ${map.stats.estimatedFiles} | ${map.edges.length} (${estimated} est.) | ${found} (${share}) | ${missed} | ${ms} ms |`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
