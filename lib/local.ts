// Reads a folder on your computer, so you can test RepoPolis on your own projects offline.
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { mediaKind, toSourceFiles, type LeftOut, type RawFile } from "./files.ts";
import { chooseFiles, walk, type Folder } from "./folders.ts";
import { readUnityNote, usesUnityCodes, type UnityCodes } from "./games.ts";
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

/** `unread` lists the files that were there but couldn't be read. `read` is only for tests. */
export async function readLocalFolder(
  root: string,
  read = (path: string): Promise<Uint8Array> => readFile(path),
): Promise<{ files: SourceFile[]; skipped: number; tooMany: number; leftOut: LeftOut[]; unread: string[]; codes: UnityCodes }> {
  const { found, unopened, tooMany, notes } = await walk(onDisk(root));
  const chosen = chooseFiles(found, false);
  const entries: RawFile[] = [];
  const unread: string[] = [];
  for (const { path, size } of chosen.files) {
    // A file that another program holds open, or that was deleted a moment ago, shouldn't stop the rest.
    const data = mediaKind(path) ? new Uint8Array() : await read(join(root, path)).catch(() => null);
    if (data) entries.push({ path, size, data });
    else unread.push(path);
  }
  const codes: UnityCodes = new Map();
  if (usesUnityCodes(chosen.files)) for (const { path } of chosen.files) {
    const note = `${path}.meta`, data = notes.has(note) && (await read(join(root, note)).catch(() => null));
    if (data) readUnityNote(note, new TextDecoder().decode(data), codes);
  }
  if (!entries.length && unread.length) throw new Error(`None of the files in ${root} could be read. Check that they still exist and that you may open them.`);
  const { files, binary } = toSourceFiles(entries);
  return { files, skipped: chosen.skipped + unopened + tooMany + binary + unread.length, tooMany: chosen.tooMany + tooMany, leftOut: chosen.leftOut, unread, codes };
}
