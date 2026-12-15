// Reads a folder someone picks or drops on the page. Everything happens in their browser:
// no file is sent to our server.
import { LIMITS, shouldSkip } from "./files.ts";
import type { RepoMap } from "./types.ts";

export interface PickedFolder {
  name: string;
  files: { path: string; file: File }[];
  skipped: number;
  /** True when the folder had more files than we map. */
  truncated: boolean;
}

const emptyFolder = (name: string): PickedFolder => ({ name, files: [], skipped: 0, truncated: false });

/** Adds a file unless the skip rules leave it out. Returns false once the folder is full. */
function addFile(folder: PickedFolder, path: string, file: File): boolean {
  if (shouldSkip(path, file.size)) folder.skipped++;
  else if (folder.files.length >= LIMITS.maxFiles) folder.truncated = true;
  else folder.files.push({ path, file });
  return !folder.truncated;
}

// shouldSkip looks at parent folders, so test a pretend file inside this one. Not opening
// node_modules at all is what keeps big projects fast.
const skipFolder = (path: string) => shouldSkip(`${path}/x`, 0);

/** Chrome and Edge: the folder comes as a handle we can walk ourselves. */
export async function readHandle(root: FileSystemDirectoryHandle): Promise<PickedFolder> {
  const folder = emptyFolder(root.name);
  const walk = async (dir: FileSystemDirectoryHandle, prefix: string): Promise<boolean> => {
    for await (const entry of dir.values()) {
      const path = prefix + entry.name;
      if (entry.kind === "directory") {
        if (!skipFolder(path) && !(await walk(entry as FileSystemDirectoryHandle, `${path}/`))) return false;
      } else if (!addFile(folder, path, await (entry as FileSystemFileHandle).getFile())) return false;
    }
    return true;
  };
  await walk(root, "");
  return folder;
}

/** A folder dropped on the page. This older API works in every browser. */
export async function readDropped(root: FileSystemDirectoryEntry): Promise<PickedFolder> {
  const folder = emptyFolder(root.name);
  const walk = async (dir: FileSystemDirectoryEntry, prefix: string): Promise<boolean> => {
    const reader = dir.createReader();
    // readEntries hands out about 100 at a time, and an empty list means it's done.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch.length) return true;
      for (const entry of batch) {
        const path = prefix + entry.name;
        if (entry.isDirectory) {
          if (!skipFolder(path) && !(await walk(entry as FileSystemDirectoryEntry, `${path}/`))) return false;
        } else {
          const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
          if (!addFile(folder, path, file)) return false;
        }
      }
    }
  };
  await walk(root, "");
  return folder;
}

/** Firefox and Safari: a normal file input gives one flat list, with paths like "my-site/css/main.css". */
export function readFileList(list: FileList | File[]): PickedFolder {
  const files = [...list];
  const folder = emptyFolder(files[0]?.webkitRelativePath.split("/")[0] || "folder");
  for (const file of files) if (!addFile(folder, file.webkitRelativePath.split("/").slice(1).join("/"), file)) break;
  return folder;
}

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
