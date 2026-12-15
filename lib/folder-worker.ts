// Maps a picked folder in a background thread, so the page doesn't freeze on big projects.
import { buildRepoMap } from "./analyze.ts";
import { toSourceFiles } from "./files.ts";
import type { PickedFolder } from "./folder.ts";
import { browserParser } from "./parser-browser.ts";

self.onmessage = async ({ data: folder }: MessageEvent<PickedFolder>) => {
  try {
    const entries = [];
    for (const { path, file } of folder.files) entries.push({ path, data: new Uint8Array(await file.arrayBuffer()) });
    const { files, skipped, truncated } = toSourceFiles(entries);
    const map = await buildRepoMap(
      {
        repo: { source: "local", name: folder.name, ref: "local" },
        files,
        skipped: folder.skipped + skipped,
        truncated: folder.truncated || truncated,
      },
      browserParser,
    );
    self.postMessage({ map });
  } catch (err) {
    console.error(err);
    self.postMessage({ error: "Something went wrong while reading that folder. Please try again." });
  }
};
