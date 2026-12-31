// Small path helpers for "/"-separated repo paths. Node's path module does the same job,
// but it doesn't exist in the browser, where picked folders are mapped.

/** The folder a file is in, or "" for files at the top of the repo. */
export function dirOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}

export function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Follows "./" and "../" from a folder. Returns "" when the path climbs out of the repo. */
export function joinPath(dir: string, relative: string): string {
  const out: string[] = [];
  for (const part of `${dir}/${relative}`.split("/")) {
    if (!part || part === ".") continue;
    if (part !== "..") out.push(part);
    else if (out.pop() === undefined) return "";
  }
  return out.join("/");
}

/** Among several matches, prefer the one that shares the most folders with the importing file. */
export function closest(paths: string[], from: string): string {
  if (paths.length === 1) return paths[0];
  const shortest = (all: string[]) => all.reduce((best, path) => (path.length < best.length ? path : best));
  // From the inside out: its own folder first, then the one around that. A project can have 2,000 files with the same name,
  // so no path is cut in pieces here: that took most of the time.
  for (let folder = from; ; ) {
    const inside = `${folder}/`, near = paths.filter((path) => path.startsWith(inside) || path === folder);
    if (near.length) return shortest(near);
    const end = folder.lastIndexOf("/");
    if (end < 0) return shortest(paths);
    folder = folder.slice(0, end);
  }
}
