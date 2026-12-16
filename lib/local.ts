// Reads a folder on your computer, so you can test RepoAtlas on your own projects offline.
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { mediaKind, toSourceFiles, type LeftOut, type RawFile } from "./files.ts";
import { chooseFiles, walk, type Folder } from "./folders.ts";
import type { SourceFile } from "./types.ts";

const onDisk = (dir: string): Folder<{ size: number }> => ({
  list: async () => (await readdir(dir, { withFileTypes: true })).map((entry) => ({
    name: entry.name,
    ...(entry.isDirectory() ? { folder: onDisk(join(dir, entry.name)) } : {
      open: async () => {
        const info = await stat(join(dir, entry.name));
        if (!info.isFile()) throw new Error("not a file"); // a link to a folder could go round in circles
        return info;
      },
    }),
  })),
});

export async function readLocalFolder(root: string): Promise<{ files: SourceFile[]; skipped: number; tooMany: number; leftOut: LeftOut[] }> {
  const { found, unopened, tooMany } = await walk(onDisk(root));
  const chosen = chooseFiles(found, false);
  const entries: RawFile[] = [];
  for (const { path, size } of chosen.files) entries.push({ path, size, data: mediaKind(path) ? new Uint8Array() : await readFile(join(root, path)) });
  const { files, binary } = toSourceFiles(entries);
  return { files, skipped: chosen.skipped + unopened + tooMany + binary, tooMany: chosen.tooMany + tooMany, leftOut: chosen.leftOut };
}
