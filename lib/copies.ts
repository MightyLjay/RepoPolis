// The same file in more than one folder. A project can hold one app for each toolkit, and a course holds one for the
// start and one for the end of a lesson. Someone who has seen one of these files learns nothing from the next.
import { dirOf } from "./paths.ts";
import type { RepoFile, RepoMap } from "./types.ts";
import { count, nameOfFile } from "./words.ts";

const found = new WeakMap<RepoMap, Map<string, RepoFile[]>>();

/** Each file that's in more folders, with all the files that are the same, itself too. */
function copiesIn(map: RepoMap): Map<string, RepoFile[]> {
  const known = found.get(map);
  if (known) return known;
  const alike = new Map<string, RepoFile[]>();
  for (const file of map.files) {
    if (!file.bytes) continue;
    // "a/form/error.tsx" and "b/form/error.tsx" can be the same. "app/page.tsx" and "app/chat/page.tsx" are two pages, even with the same text.
    const names = file.symbols?.map((s) => s.name), like = JSON.stringify([nameOfFile(file.path), nameOfFile(dirOf(file.path)), file.language, names?.length ? names : file.imports]);
    const same = alike.get(like);
    if (same) same.push(file);
    else alike.set(like, [file]);
  }
  const copies = new Map<string, RepoFile[]>();
  for (const files of alike.values()) {
    let group: RepoFile[] = [];
    for (const file of files.sort((a, b) => a.bytes - b.bytes)) {
      if (group.length && !isSame(group[0], file)) group = [];
      group.push(file);
      if (group.length > 1) for (const one of group) copies.set(one.path, group);
    }
  }
  found.set(map, copies);
  return copies;
}

/**
 * For two files with the same names in them, the longer one last. They can differ a little: one app has "class" where the other
 * has "className", or takes its links from another toolkit. But what Svelte does with a tag in the browser and on the server are
 * two things, and those files use other files.
 */
function isSame(one: RepoFile, other: RepoFile): boolean {
  if (one.bytes === other.bytes && one.lines === other.lines) return true;
  // The fewer names two files share, the less those say. Two pages can have the same style sheets, and other words in between.
  const names = one.symbols?.length ?? 0, most = names > 1 ? 1.04 : names ? 1.02 : one.imports.length ? 1.01 : 1;
  const uses = new Set(one.imports), both = other.imports.filter((i) => uses.has(i)).length;
  return other.bytes <= one.bytes * most && Math.abs(other.lines - one.lines) <= Math.max(1, one.lines * 0.06) && both * 3 >= Math.max(one.imports.length, other.imports.length) * 2;
}

/** The same list with every file once. Of its copies it takes the one closest to `near`, so that an answer stays in one app. */
export function withoutCopies<T>(map: RepoMap, all: T[], fileOf: (one: T) => RepoFile, near = all[0] && fileOf(all[0]).path): T[] {
  const copies = copiesIn(map);
  if (!copies.size || all.length < 2) return all;
  const here = new Map(all.map((one) => [fileOf(one).path, one])), shared = ({ path }: RepoFile) => foldersShared(path, near!);
  const seen = new Set<RepoFile[]>();
  return all.flatMap((one) => {
    const group = copies.get(fileOf(one).path);
    if (!group) return [one];
    if (seen.has(group)) return [];
    seen.add(group);
    const closest = group.filter((f) => here.has(f.path)).reduce((a, b) => (shared(b) > shared(a) ? b : a), fileOf(one));
    return [here.get(closest.path)!];
  });
}

function foldersShared(one: string, other: string): number {
  const a = one.split("/"), b = other.split("/");
  let i = 0;
  while (i < a.length - 1 && a[i] === b[i]) i++;
  return i;
}

/** "2 other folders have the same file." */
export function whereElse(map: RepoMap, file: RepoFile): string | undefined {
  const others = (copiesIn(map).get(file.path) ?? []).filter((f) => f !== file);
  if (!others.length) return undefined;
  const same = `${others.every((f) => f.bytes === file.bytes) ? "" : "nearly "}the same file`;
  return others.length === 1 ? `Another folder has ${same}.` : `${count(others.length, "other folder")} have ${same}.`;
}
