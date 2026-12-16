// Maps a picked folder in a background thread, so the page doesn't freeze on big projects.
import { buildRepoMap } from "./analyze.ts";
import { mediaKind, toSourceFiles, type RawFile } from "./files.ts";
import type { PickedFolder } from "./folder.ts";
import { browserParser } from "./parser-browser.ts";

self.onmessage = async ({ data: folder }: MessageEvent<PickedFolder>) => {
  try {
    const entries: RawFile[] = [];
    for (const { path, file } of folder.files) {
      const data = mediaKind(path) ? new Uint8Array() : new Uint8Array(await file.arrayBuffer());
      entries.push({ path, size: file.size, data });
    }
    const { files, skipped, truncated } = toSourceFiles(entries, folder.built);
    const map = await buildRepoMap(
      {
        repo: { source: "local", name: folder.name, ref: "local" },
        files,
        skipped: folder.skipped + skipped,
        truncated: folder.truncated || truncated,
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
