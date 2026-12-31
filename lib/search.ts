// Finds files, folders and functions by name while someone types.
import { isTest } from "./files.ts";
import type { RepoMap } from "./types.ts";
import { nameOfFile } from "./words.ts";

export interface SearchHit {
  kind: "file" | "folder" | "function";
  /** File or folder path. For a function, the file it's in. */
  path: string;
  /** What to show in bold: the file name, folder or function. */
  title: string;
  /** What to show after it, so that no two results look the same. */
  where: string;
  line?: number;
}

export function searchMap(map: RepoMap, text: string, limit = 8): SearchHit[] {
  const query = asName(text);
  if (!query) return [];
  // "staff login" also finds StaffLogin and staff-login.
  const loose = /\s/.test(query);
  const tight = (name: string) => name.replace(/[\s_-]+/g, "");
  const match = (name: string) => (loose ? score(tight(name), tight(query)) : score(name, query));
  const hits: (Omit<SearchHit, "where"> & { score: number })[] = [];
  for (const d of map.districts) {
    const found = match(d.path.toLowerCase()) || (d.label && match(d.label.toLowerCase()));
    if (found) hits.push({ kind: "folder", path: d.path, title: d.label || d.path, score: found + 2 });
  }
  for (const f of map.files) {
    const name = f.path.split("/").pop()!;
    const weight = isTest(f.path) ? 0.6 : 1; // the code itself comes before its tests
    // A match in the file's name says more than one somewhere in its path. Busy files break ties.
    const found = match(name.toLowerCase()) * 2 || match(f.path.toLowerCase());
    if (found) hits.push({ kind: "file", path: f.path, title: name, score: found * weight + Math.min(5, Math.log2(1 + f.importedBy)) });
    if (query.length < 2) continue;
    for (const s of f.symbols ?? []) {
      const title = s.in ? `${s.in}.${s.name}` : s.name;
      const found = match(s.name.toLowerCase()) || (query.includes(".") && match(title.toLowerCase()));
      if (found) hits.push({ kind: "function", path: f.path, title, line: s.line, score: found * 1.6 * weight });
    }
  }
  // In code that's squeezed onto one line, a name can be there many times.
  const seen = new Set<string>();
  const isNew = ({ kind, path, title, line }: Omit<SearchHit, "where">) => {
    const key = [kind, path, title, line].join("\n");
    return !seen.has(key) && !!seen.add(key);
  };
  const best = hits.sort((a, b) => b.score - a.score || a.path.length - b.path.length).filter(isNew).slice(0, limit);
  return best.map(({ kind, path, title, line }) => {
    if (kind !== "function") return { kind, path, title, where: path };
    const twins = best.filter((other) => other.kind === "function" && other.path === path && other.title === title);
    // The line comes first, because a long name is cut off at its end.
    return { kind, path, title, line, where: `${twins.length > 1 ? `line ${line} in ` : ""}${shortestName(path, map)}` };
  });
}

/** "cart.ts", with as many of its folders as it takes to tell it from the other files with that name: "shop/cart.ts". */
function shortestName(path: string, map: RepoMap): string {
  const parts = path.split("/");
  let name = parts.pop()!;
  let twins = map.files.filter((f) => f.path !== path && nameOfFile(f.path) === name);
  while (twins.length && parts.length) {
    name = `${parts.pop()}/${name}`;
    twins = twins.filter((f) => f.path.endsWith(`/${name}`) || f.path === name);
  }
  return name;
}

/** People paste a name with what's around it in the code: "useCart()", "./src/cart.ts", "src\cart.ts" or "Cart::total". */
const asName = (text: string) => text.trim().toLowerCase().replace(/^["'`]+|["'`]+$/g, "").replace(/\(\)?$/, "").replace(/\\/g, "/").replace(/::/g, ".").replace(/^\.?\//, "");

/** 0 = no match. Exact names score highest, then beginnings, then the start of a word, then anywhere. */
function score(text: string, query: string): number {
  if (text === query || text.replace(/\.[^.]+$/, "") === query) return 20;
  if (text.startsWith(query)) return 14;
  const at = text.indexOf(query);
  if (at === -1) return 0;
  return /[\W_]/.test(text[at - 1]) ? 10 : 6;
}
