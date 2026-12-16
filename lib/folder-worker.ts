// Maps a picked folder in a background thread, so the page doesn't freeze on big projects.
import { buildRepoMap } from "./analyze.ts";
import { mediaKind, toSourceFiles, type RawFile } from "./files.ts";
import type { PickedFolder } from "./folder.ts";
import { browserParser } from "./parser-browser.ts";

self.onmessage = async ({ data: folder }: MessageEvent<PickedFolder>) => {
  try {
    const entries: RawFile[] = [];
    let unreadable = 0;
    for (const { path, file } of folder.files) {
      // One locked or just deleted file shouldn't stop the whole folder.
      const data = mediaKind(path) ? new ArrayBuffer(0) : await file.arrayBuffer().catch(() => null);
      if (data) entries.push({ path, size: file.size, data: new Uint8Array(data) });
      else unreadable++;
    }
    if (!entries.length && unreadable) throw new Error("None of the files could be read.");
    const { files, skipped, tooMany } = toSourceFiles(entries, folder.built);
    const map = await buildRepoMap(
      {
        repo: { source: "local", name: folder.name, ref: "local" },
        files,
        skipped: folder.skipped + skipped + unreadable,
        tooMany: folder.tooMany + tooMany,
        leftOut: folder.leftOut,
      },
      browserParser,
    );
    self.postMessage({ map });
  } catch (err) {
    console.error(err);
    self.postMessage({ error: "Something went wrong while reading that folder. Please try again." });
  }
};
