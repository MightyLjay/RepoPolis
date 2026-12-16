// Reads a folder on your computer, so you can test RepoAtlas on your own projects offline.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { LIMITS, canBeLinked, folderRule, isOnlyABuild, mediaKind, shouldSkip, toSourceFiles, type LeftOut, type RawFile } from "./files.ts";
import type { SourceFile } from "./types.ts";

interface LocalFolder {
  files: SourceFile[];
  skipped: number;
  truncated: boolean;
  leftOut: LeftOut[];
}

export function readLocalFolder(root: string): LocalFolder {
  const folder = read(root, false);
  return isOnlyABuild(folder.files, folder.leftOut) ? read(root, true) : folder;
}

function read(root: string, built: boolean): LocalFolder {
  const entries: RawFile[] = [];
  const leftOut: LeftOut[] = [];
  let skippedEarly = 0;

  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const rel = relative(root, full).split(sep).join("/");
      const info = statSync(full);
      if (info.isDirectory()) {
        if (folderRule(rel, built) !== "never") walk(full);
        continue;
      }
      if (!info.isFile()) continue;
      if (shouldSkip(rel, info.size, built)) {
        skippedEarly++;
        if (canBeLinked(rel) && leftOut.length < LIMITS.maxLeftOut) leftOut.push({ path: rel, size: info.size });
        continue;
      }
      entries.push({ path: rel, size: info.size, data: mediaKind(rel) ? new Uint8Array() : readFileSync(full) });
    }
  };
  walk(root);

  const result = toSourceFiles(entries, built);
  return { ...result, skipped: result.skipped + skippedEarly, leftOut };
}
