// Reads a folder someone picks or drops on the page. Everything happens in their browser:
// no file is sent to our server.
import { LIMITS, canBeLinked, folderRule, isOnlyABuild, mostTelling, shouldSkip, type LeftOut } from "./files.ts";
import type { RepoMap } from "./types.ts";

export interface PickedFolder {
  name: string;
  files: { path: string; file: File }[];
  skipped: number;
  /** How many files didn't fit on the map. */
  tooMany: number;
  /** Files we don't read, in case a page links to them. */
  leftOut: LeftOut[];
  /** True when the folder holds nothing but a finished website in "dist" or "build", so we read that. */
  built: boolean;
}

/** Adds one file, or counts it as skipped when the browser can't open it (null). */
type AddFile = (path: string, file: File | null) => void;

/** An empty folder, and a function that adds files to it unless the skip rules leave them out. */
function newFolder(name: string, built: boolean): { folder: PickedFolder; addFile: AddFile } {
  const folder: PickedFolder = { name, files: [], skipped: 0, tooMany: 0, leftOut: [], built };
  const addFile: AddFile = (path, file) => {
    if (file && !shouldSkip(path, file.size, built)) {
      if (folder.files.length < LIMITS.maxFound) folder.files.push({ path, file });
      else folder.tooMany++;
      return;
    }
    folder.skipped++;
    if (file && canBeLinked(path) && folderRule(path) !== "never" && folder.leftOut.length < LIMITS.maxLeftOut) folder.leftOut.push({ path, size: file.size });
  };
  return { folder, addFile };
}

/** Reads the folder once, and once more when it turns out to hold only a finished website. */
async function readTwice(read: (built: boolean) => PickedFolder | Promise<PickedFolder>): Promise<PickedFolder> {
  // The browser's own message for this is a riddle.
  let folder = await Promise.resolve(read(false)).catch(() => { throw new Error("Your browser couldn't open that folder. Check that it still exists and that you may read it."); });
  if (isOnlyABuild(folder.files, folder.leftOut)) folder = await read(true);
  const kept = mostTelling(folder.files.map(({ path, file }) => ({ path, file, size: file.size })));
  return { ...folder, files: kept, tooMany: folder.tooMany + folder.files.length - kept.length };
}

/**
 * Whether to open a file at all. Asking the browser for a file takes time, and a "vendor" folder can hold
 * 20,000 of them, so there we only ask for the kinds a page can link to.
 * Folders with the rule "never", such as node_modules, aren't opened either. That keeps big projects fast.
 */
const worthOpening = (path: string, folder: PickedFolder) =>
  folder.files.length < LIMITS.maxFound && (folderRule(path, folder.built) === "read" || (canBeLinked(path) && folder.leftOut.length < LIMITS.maxLeftOut));

/** Some files can't be opened: locked, a link to nowhere, or deleted a moment ago. The rest of the folder still can. */
const orNull = <T>(opening: Promise<T>): Promise<T | null> => opening.catch(() => null);

/** Chrome and Edge: the folder comes as a handle we can walk ourselves. */
export const readHandle = (root: FileSystemDirectoryHandle) => readTwice(async (built) => {
  const { folder, addFile } = newFolder(root.name, built);
  const walk = async (dir: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
    for await (const entry of dir.values()) {
      const path = prefix + entry.name;
      if (entry.kind === "directory") {
        if (folderRule(path, built) !== "never") await orNull(walk(entry as FileSystemDirectoryHandle, `${path}/`));
      } else if (worthOpening(path, folder)) addFile(path, await orNull((entry as FileSystemFileHandle).getFile()));
    }
  };
  await walk(root, "");
  return folder;
});

/** A folder dropped on the page. This older API works in every browser. */
export const readDropped = (root: FileSystemDirectoryEntry) => readTwice(async (built) => {
  const { folder, addFile } = newFolder(root.name, built);
  const walk = async (dir: FileSystemDirectoryEntry, prefix: string): Promise<void> => {
    const reader = dir.createReader();
    // readEntries hands out about 100 at a time, and an empty list means it's done.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch.length) return;
      for (const entry of batch) {
        const path = prefix + entry.name;
        if (entry.isDirectory) {
          if (folderRule(path, built) !== "never") await orNull(walk(entry as FileSystemDirectoryEntry, `${path}/`));
        } else if (worthOpening(path, folder)) {
          addFile(path, await orNull(new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))));
        }
      }
    }
  };
  await walk(root, "");
  return folder;
});

/** Firefox and Safari: a normal file input gives one flat list, with paths like "my-site/css/main.css". */
export const readFileList = (list: FileList | File[]) => readTwice((built) => {
  const files = [...list];
  const { folder, addFile } = newFolder(files[0]?.webkitRelativePath.split("/")[0] || "folder", built);
  for (const file of files) addFile(file.webkitRelativePath.split("/").slice(1).join("/"), file);
  return folder;
});

/** Builds the map in a background thread. */
export function mapFolder(folder: PickedFolder): Promise<RepoMap> {
  if (!folder.files.length) return Promise.reject(new Error("There's nothing to map in that folder. Pick one with code in it."));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./folder-worker.ts", import.meta.url));
    const finish = () => worker.terminate();
    worker.onmessage = ({ data }: MessageEvent<{ map?: RepoMap; error?: string }>) => {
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
