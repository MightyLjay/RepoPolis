// Reads a folder someone picks or drops on the page. Everything happens in their browser:
// no file is sent to our server.
import { LIMITS, canBeLinked, createFileLimit, folderRule, isOnlyABuild, mediaKind, shouldSkip, type LeftOut } from "./files.ts";
import type { RepoMap } from "./types.ts";

export interface PickedFolder {
  name: string;
  files: { path: string; file: File }[];
  skipped: number;
  /** True when the folder had more files than we map. */
  truncated: boolean;
  /** Files we don't read, in case a page links to them. */
  leftOut: LeftOut[];
  /** True when the folder holds nothing but a finished website in "dist" or "build", so we read that. */
  built: boolean;
}

type AddFile = (path: string, file: File) => boolean;

/** An empty folder, and a function that adds files to it unless the skip rules leave them out. */
function newFolder(name: string, built: boolean): { folder: PickedFolder; addFile: AddFile } {
  const folder: PickedFolder = { name, files: [], skipped: 0, truncated: false, leftOut: [], built };
  const fits = createFileLimit();
  // Returns false once there's no room for more code, so the caller can stop looking.
  const addFile: AddFile = (path, file) => {
    if (shouldSkip(path, file.size, built)) {
      folder.skipped++;
      if (canBeLinked(path) && folderRule(path) !== "never" && folder.leftOut.length < LIMITS.maxLeftOut) folder.leftOut.push({ path, size: file.size });
    } else if (fits(path)) folder.files.push({ path, file });
    else {
      folder.truncated = true;
      return mediaKind(path) !== undefined;
    }
    return true;
  };
  return { folder, addFile };
}

/** Reads the folder once, and once more when it turns out to hold only a finished website. */
async function readTwice(read: (built: boolean) => PickedFolder | Promise<PickedFolder>): Promise<PickedFolder> {
  const folder = await read(false);
  return isOnlyABuild(folder.files, folder.leftOut) ? read(true) : folder;
}

/**
 * Whether to open a file at all. Asking the browser for a file takes time, and a "vendor" folder can hold
 * 20,000 of them, so there we only ask for the kinds a page can link to.
 * Folders with the rule "never", such as node_modules, aren't opened either. That keeps big projects fast.
 */
const worthOpening = (path: string, folder: PickedFolder) =>
  folderRule(path, folder.built) === "read" || (canBeLinked(path) && folder.leftOut.length < LIMITS.maxLeftOut);

/** Chrome and Edge: the folder comes as a handle we can walk ourselves. */
export const readHandle = (root: FileSystemDirectoryHandle) => readTwice(async (built) => {
  const { folder, addFile } = newFolder(root.name, built);
  const walk = async (dir: FileSystemDirectoryHandle, prefix: string): Promise<boolean> => {
    for await (const entry of dir.values()) {
      const path = prefix + entry.name;
      if (entry.kind === "directory") {
        if (folderRule(path, built) !== "never" && !(await walk(entry as FileSystemDirectoryHandle, `${path}/`))) return false;
      } else if (worthOpening(path, folder) && !addFile(path, await (entry as FileSystemFileHandle).getFile())) return false;
    }
    return true;
  };
  await walk(root, "");
  return folder;
});

/** A folder dropped on the page. This older API works in every browser. */
export const readDropped = (root: FileSystemDirectoryEntry) => readTwice(async (built) => {
  const { folder, addFile } = newFolder(root.name, built);
  const walk = async (dir: FileSystemDirectoryEntry, prefix: string): Promise<boolean> => {
    const reader = dir.createReader();
    // readEntries hands out about 100 at a time, and an empty list means it's done.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch.length) return true;
      for (const entry of batch) {
        const path = prefix + entry.name;
        if (entry.isDirectory) {
          if (folderRule(path, built) !== "never" && !(await walk(entry as FileSystemDirectoryEntry, `${path}/`))) return false;
        } else if (worthOpening(path, folder)) {
          const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
          if (!addFile(path, file)) return false;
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
  for (const file of files) if (!addFile(file.webkitRelativePath.split("/").slice(1).join("/"), file)) break;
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
