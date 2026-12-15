// Reads a folder on your computer, so you can test RepoAtlas on your own projects offline.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { shouldSkip, toSourceFiles } from "./files.ts";
import type { SourceFile } from "./types.ts";

export function readLocalFolder(root: string): { files: SourceFile[]; skipped: number; truncated: boolean } {
  const entries: { path: string; data: Buffer }[] = [];
  let skippedEarly = 0;

  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const rel = relative(root, full).split(sep).join("/");
      const info = statSync(full);
      if (info.isDirectory()) {
        // shouldSkip looks at parent folders, so test a pretend file inside this one.
        if (!shouldSkip(`${rel}/x`, 0)) walk(full);
        continue;
      }
      if (!info.isFile()) continue;
      if (shouldSkip(rel, info.size)) {
        skippedEarly++;
        continue;
      }
      entries.push({ path: rel, data: readFileSync(full) });
    }
  };
  walk(root);

  const result = toSourceFiles(entries);
  return { ...result, skipped: result.skipped + skippedEarly };
}
