// Maps a GitHub repo the way the server does and reports its time and peak memory.
//
//   npm run memory -- shadcn-ui/taxonomy
//   npm run memory -- shadcn-ui/taxonomy --without-fix   (lets Node speed up the grammars, as before the fix)
import { parseGitHubUrl } from "../lib/github.ts";
import { mapGitHubRepo } from "../lib/map-github.ts";

async function main() {
  const [link, option] = process.argv.slice(2);
  if (!link) {
    console.log("Usage: npm run memory -- <github url or owner/repo> [--without-fix]");
    process.exit(1);
  }
  // lib/parser-node.ts turns the speed-up off with this call. Ignoring the call keeps it on.
  if (option === "--without-fix") process.getBuiltinModule("node:v8").setFlagsFromString = () => {};

  let peak = 0;
  const sample = () => { peak = Math.max(peak, process.memoryUsage.rss()); };
  const timer = setInterval(sample, 20);
  const started = Date.now();
  const { map } = await mapGitHubRepo(parseGitHubUrl(link));
  clearInterval(timer);
  sample();

  const { files, lines } = map.stats;
  const megabytes = Math.round(peak / 1_000_000);
  console.log(`${map.repo.owner}/${map.repo.name}: ${files.toLocaleString("en")} files, ${lines.toLocaleString("en")} lines`);
  console.log(`  ${((Date.now() - started) / 1000).toFixed(1)} s with the download, ${megabytes.toLocaleString("en")} MB at most${option === "--without-fix" ? ", without the memory fix" : ""}`);
}

main().catch((err) => {
  console.error(`\n${(err as Error).message}`);
  process.exit(1);
});
