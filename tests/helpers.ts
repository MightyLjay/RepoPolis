import { gzipSync } from "node:zlib";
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

/** A .tar.gz like GitHub sends: one folder around everything. */
export function archive(files: Record<string, string | Buffer>, commit = "a".repeat(40)): Buffer {
  const blocks: Buffer[] = [];
  const add = (name: string, data: Buffer, type = "0") => {
    const header = Buffer.alloc(512);
    header.write(name.slice(0, 100), 0);
    header.write(data.length.toString(8).padStart(11, "0"), 124);
    header.write(type, 156);
    header.write("ustar", 257);
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  };
  const note = (key: string, value: string) => {
    const rest = ` ${key}=${value}\n`;
    const length = rest.length + String(rest.length + 3).length;
    return Buffer.from(`${length}${rest}`);
  };
  add("pax_global_header", note("comment", commit), "g");
  add("site-1.0/", Buffer.alloc(0), "5");
  for (const [path, text] of Object.entries(files)) {
    const name = `site-1.0/${path}`;
    if (name.length > 100) add("long", note("path", name), "x");
    add(name, Buffer.from(text));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
