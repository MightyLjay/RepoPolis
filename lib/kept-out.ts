// Some projects keep files out of their downloads: with "/tests export-ignore" in ".gitattributes", git leaves the tests out
// of every archive, and an archive is what we read. Composer does that even with its own readme. This finds out what's
// missing, and fetches the files that are called by their name. What's in a folder nobody tells us, so a visitor reads about those.
import { LIMITS, type RawFile } from "./files.ts";
import { rawFileUrl } from "./source.ts";
import type { RepoMap } from "./types.ts";

export const ATTRIBUTES = ".gitattributes";
/** How much of it to read, in bytes. Long ones have about 10,000. */
export const LONGEST_ATTRIBUTES = 64_000;

const MOST_FILES = 40;
const AT_ONCE = 8;
const WAIT_MS = 5000;

/** In these names a "*" or "?" stands for other letters. */
const IS_PATTERN = /[*?[\]\\]/;
const FILES_WITHOUT_ENDING = /^(\w*license|copying|authors|changelog|makefile|dockerfile|gemfile|rakefile|procfile|vagrantfile)$/i;
const FOLDERS_WITH_DOT = /^\.(github|gitlab|circleci|docker|devcontainer|husky|storybook)$/;
/** False for "phpunit.xml" and ".editorconfig". When GitHub doesn't have those, the project has no such file, and there's nothing to tell. */
const canBeFolder = (path: string) => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.startsWith(".") ? FOLDERS_WITH_DOT.test(name) : !name.includes(".") && !FILES_WITHOUT_ENDING.test(name) && name !== name.toUpperCase();
};

/** What ".gitattributes" keeps out of downloads, without the "/" around it: "/tests/ export-ignore" → "tests". */
export function keptOut(attributes: string): string[] {
  const kept = new Map<string, boolean>();
  for (const line of attributes.slice(0, LONGEST_ATTRIBUTES).split("\n")) {
    const [pattern, ...words] = line.trim().split(/\s+/);
    const says = words.filter((w) => w.replace(/^[-!]/, "") === "export-ignore").at(-1);
    const path = pattern.replace(/^\.?\//, "").replace(/\/(\*{1,2})?$/, "");
    if (!says || !path || /^[#"]/.test(pattern) || path.split("/").some((part) => !part || part === "." || part === "..")) continue;
    kept.set(path, says === "export-ignore");
  }
  return [...kept].filter(([, isKept]) => isKept).map(([path]) => path);
}

/** Whether a name with one "*" stands for this file too: "*.md" does for "README.md". */
function standsFor(pattern: string, file: string): boolean {
  const [start, end, ...more] = pattern.split("*");
  return end !== undefined && !more.length && file.length >= start.length + end.length && file.startsWith(start) && file.endsWith(end);
}

/** The bytes of a file, "none" when GitHub doesn't have it, or nothing when it's too big or didn't arrive. */
async function fetchFile(repo: RepoMap["repo"], path: string, most: number, signal: AbortSignal): Promise<Buffer | "none" | undefined> {
  try {
    const res = await fetch(rawFileUrl(repo, path), { headers: { "User-Agent": "RepoPolis" }, signal });
    if (res.status === 404) return "none";
    if (!res.ok || !res.body) return undefined;
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > most) return undefined; // leaving the loop also stops the download
      parts.push(part);
    }
    return Buffer.concat(parts);
  } catch {
    return undefined;
  }
}

/**
 * Looks for what's missing in a download. `attributes` is the text of ".gitattributes", if that one came along: many projects keep it out too.
 * A map without these files is still a good map, so nothing here can fail.
 */
export async function findKeptOut(repo: RepoMap["repo"], attributes: string | undefined, arrived: string[]): Promise<{ files: RawFile[]; missing: string[] }> {
  const signal = AbortSignal.timeout(WAIT_MS);
  const own = attributes ?? (await fetchFile(repo, ATTRIBUTES, LONGEST_ATTRIBUTES, signal));
  if (!own || own === "none") return { files: [], missing: [] };

  const have = new Set(arrived);
  for (const path of arrived) for (let at = path.indexOf("/"); at > 0; at = path.indexOf("/", at + 1)) have.add(path.slice(0, at));
  const patterns = keptOut(own.toString()), named = patterns.filter((path) => !IS_PATTERN.test(path) && !have.has(path) && path !== ".git").slice(0, MOST_FILES);
  const hasReadme = arrived.some((path) => /^readme[^/]*$/i.test(path)) || named.some((path) => /^readme[^/]*$/i.test(path));
  if (!hasReadme && patterns.some((pattern) => standsFor(pattern, "README.md"))) named.push("README.md");

  const files: RawFile[] = [], missing = patterns.includes("*") ? ["*"] : [];
  const todo = [...named];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let path = todo.shift(); path; path = todo.shift()) {
      const data = await fetchFile(repo, path, LIMITS.maxFileBytes, signal);
      if (data instanceof Buffer) files.push({ path, size: data.length, data });
      else if (!data || canBeFolder(path)) missing.push(path);
    }
  }));
  // In the order of the project itself, and folders like ".github" last: those say the least about it.
  const place = (path: string) => patterns.indexOf(path) + (path.startsWith(".") ? patterns.length : 0);
  return { files, missing: missing.sort((a, b) => place(a) - place(b)) };
}
