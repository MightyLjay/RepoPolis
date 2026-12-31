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
  const fromParts = from.split("/");
  let best = paths[0];
  let bestScore = -1;
  for (const p of paths) {
    const parts = p.split("/");
    let score = 0;
    while (score < parts.length && score < fromParts.length && parts[score] === fromParts[score]) score++;
    if (score > bestScore || (score === bestScore && p.length < best.length)) {
      best = p;
      bestScore = score;
    }
  }
  return best;
}
