import { buildRepoMap } from "../lib/analyze.ts";
import { toSourceFiles } from "../lib/files.ts";
import { chooseFiles } from "../lib/folders.ts";
import { nodeParser } from "../lib/parser-node.ts";

/** Maps a small made-up project. Media files get an empty string, because they're never opened. */
export async function mapOf(project: Record<string, string>) {
  const entries = Object.entries(project).map(([path, text]) => ({ path, size: text.length, data: new TextEncoder().encode(text) }));
  const { files, ...rest } = chooseFiles(entries, false);
  return buildRepoMap({ repo: { source: "local", name: "test", ref: "" }, ...rest, files: toSourceFiles(files).files }, nodeParser);
}

/** Roads leaving one file, as "b.ts", "~b.ts" for an estimate, or "lib/ (folder)". */
export async function roadsFrom(file: string, project: Record<string, string>): Promise<string[]> {
  const map = await mapOf(project);
  if (!map.files.some((f) => f.path === file)) throw new Error(`${file} isn't on the map`);
  return map.edges
    .filter((e) => e.from === file)
    .map((e) => `${e.estimated ? "~" : ""}${e.to}${e.kind === "folder" ? "/ (folder)" : ""}`)
    .sort();
}

/**
 * How many milliseconds something takes, for tests that stop the code from getting slow again. The shortest of up to 8
 * tries counts, and time spent waiting for the processor doesn't, because a busy computer can only make a try slower.
 * It stops at the first try under the limit. `prepare` makes everything new for each try, so nothing is remembered from
 * the try before, and hands back the part to measure.
 */
export function quickest(limit: number, prepare: () => () => unknown): number {
  let best = Infinity;
  for (let tries = 0; tries < 8 && best >= limit; tries++) {
    const run = prepare();
    const started = performance.now(), before = process.cpuUsage();
    run();
    const { user, system } = process.cpuUsage(before);
    best = Math.min(best, performance.now() - started, (user + system) / 1000);
  }
  return Math.floor(best); // 599.7 is under 600, and rounded up it would fail
}
