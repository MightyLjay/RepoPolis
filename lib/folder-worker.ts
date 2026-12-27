// Maps a picked folder in a background thread, so the page doesn't freeze on big projects.
import { answerFolder } from "./folder-map.ts";
import type { PickedFolder } from "./folder.ts";
import { browserParser } from "./parser-browser.ts";

browserParser.prepare([]); // the page starts this thread while the visitor is still choosing a folder

self.onmessage = ({ data: folder }: MessageEvent<PickedFolder>) =>
  answerFolder(folder, browserParser, (message) => self.postMessage(message), (read, of) => self.postMessage({ read, of }));
