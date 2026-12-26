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
