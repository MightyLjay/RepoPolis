// Maps a picked folder in a background thread, so the page doesn't freeze on big projects.
import { answerFolder } from "./folder-map.ts";
import type { PickedFolder } from "./folder.ts";
import { browserParser } from "./parser-browser.ts";

self.onmessage = ({ data: folder }: MessageEvent<PickedFolder>) => answerFolder(folder, browserParser, (message) => self.postMessage(message));
