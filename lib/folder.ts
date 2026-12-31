// Reads a folder someone picks or drops on the page. Everything happens in their browser:
// no file is sent to our server.
import type { LeftOut } from "./files.ts";
import { chooseFiles, walk, type Folder } from "./folders.ts";
import { usesUnityCodes } from "./games.ts";
import type { OnRead } from "./analyze.ts";
import type { RepoMap } from "./types.ts";

export interface PickedFolder {
  name: string;
  files: { path: string; file: File }[];
  skipped: number;
  /** How many files didn't fit on the map. */
  tooMany: number;
  /** Files we don't read, in case a page links to them. */
  leftOut: LeftOut[];
  /** The notes that Unity writes next to the files of a game: "Player.cs.meta". */
  notes?: { path: string; file: File }[];
}

/** Chrome and Edge: the folder comes as a handle we can walk ourselves. */
export const readHandle = (root: FileSystemDirectoryHandle) => readFolder(root.name, fromHandle(root));

const fromHandle = (dir: FileSystemDirectoryHandle): Folder<File> => ({
  list: async () => {
    const entries: Awaited<ReturnType<Folder<File>["list"]>> = [];
    for await (const entry of dir.values()) {
      entries.push(entry.kind === "directory"
        ? { name: entry.name, folder: fromHandle(entry as FileSystemDirectoryHandle) }
        : { name: entry.name, open: () => (entry as FileSystemFileHandle).getFile() });
    }
    return entries;
  },
});

/** A folder dropped on the page. This older API works in every browser. */
export const readDropped = (root: FileSystemDirectoryEntry) => readFolder(root.name, fromEntry(root));

const fromEntry = (dir: FileSystemDirectoryEntry): Folder<File> => ({
  list: async () => {
    const reader = dir.createReader();
    const entries: FileSystemEntry[] = [];
    // readEntries hands out about 100 at a time, and an empty list means it's done.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch.length) break;
      entries.push(...batch);
    }
    return entries.map((entry) => (entry.isDirectory
      ? { name: entry.name, folder: fromEntry(entry as FileSystemDirectoryEntry) }
      : { name: entry.name, open: () => new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)) }));
  },
});

async function readFolder(name: string, root: Folder<File>): Promise<PickedFolder> {
  // The browser's own message for this is a riddle.
  const { found, unopened, tooMany, notes: closed } = await walk(root).catch(() => { throw new Error("Your browser couldn't open that folder. Check that it still exists and that you may read it."); });
  const chosen = chooseFiles(found, false), notes: { path: string; file: File }[] = [];
  const wanted = usesUnityCodes(chosen.files) ? chosen.files.map((f) => `${f.path}.meta`).filter((path) => closed.has(path)) : [];
  // A browser takes its time for every file, so some are opened at the same time.
  for (let i = 0; i < wanted.length; i += 50)
    await Promise.all(wanted.slice(i, i + 50).map((path) => closed.get(path)!().then((file) => notes.push({ path, file }), () => null)));
  return { name, ...chosen, notes, skipped: chosen.skipped + unopened + tooMany, tooMany: chosen.tooMany + tooMany };
}

/** Firefox and Safari: a normal file input gives one flat list, with paths like "my-site/css/main.css". */
export async function readFileList(list: FileList | File[]): Promise<PickedFolder> {
  const files = [...list];
  const found = files.map((file) => ({ path: file.webkitRelativePath.split("/").slice(1).join("/"), size: file.size, file }));
  const chosen = chooseFiles(found, false), wanted = new Set(usesUnityCodes(chosen.files) ? chosen.files.map((f) => `${f.path}.meta`) : []);
  return { name: files[0]?.webkitRelativePath.split("/")[0] || "folder", ...chosen, notes: found.filter((f) => wanted.has(f.path)) };
}

/** A background thread that waits for a folder. */
let waiting: Worker | null = null;

/** Loads the code reader while the visitor is still choosing a folder, so it's there when they have. */
export function prepareReader(): void {
  if (waiting) return;
  const worker = new Worker(new URL("./folder-worker.ts", import.meta.url));
  worker.onerror = () => void (waiting === worker && (waiting = null)); // so the folder gets a new one
  waiting = worker;
}

/** Builds the map in a background thread. */
export function mapFolder(folder: PickedFolder, onRead: OnRead): Promise<RepoMap> {
  if (!folder.files.length) return Promise.reject(new Error("There's nothing to map in that folder. Pick one with code in it."));
  return new Promise((resolve, reject) => {
    prepareReader();
    const worker = waiting!;
    waiting = null;
    const finish = () => worker.terminate();
    worker.onmessage = ({ data }: MessageEvent<{ map?: RepoMap; error?: string; read?: number; of?: number }>) => {
      if (data.of) return onRead(data.read!, data.of);
      finish();
      if (data.map) resolve(data.map);
      else reject(new Error(data.error));
    };
    worker.onerror = () => {
      finish();
      reject(new Error("The folder reader couldn't start. Reload the page and try again."));
    };
    worker.postMessage(folder);
  });
}
