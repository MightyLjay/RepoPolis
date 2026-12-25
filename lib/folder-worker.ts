// Maps a picked folder in a background thread, so the page doesn't freeze on big projects.
import { mapPickedFolder } from "./folder-map.ts";
import type { PickedFolder } from "./folder.ts";
import { browserParser } from "./parser-browser.ts";

self.onmessage = async ({ data: folder }: MessageEvent<PickedFolder>) => {
  self.postMessage(await mapPickedFolder(folder, browserParser));
};
