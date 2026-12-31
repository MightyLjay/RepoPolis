// Finds files, folders and functions by name while someone types.
import { isTest } from "./files.ts";
import type { RepoMap } from "./types.ts";
import { namesOfFiles } from "./words.ts";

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
  const found = hits.sort((a, b) => b.score - a.score || a.path.length - b.path.length).filter(isNew);
  // In C# and Java, one class can have ten methods called "Execute". Those only fill the rows that other names leave empty.
  const twins = new Map<string, typeof found>();
  const twinsOf = ({ kind, path, title }: Omit<SearchHit, "where">) => {
    const key = [kind, path, title].join("\n");
    return twins.get(key) ?? twins.set(key, []).get(key)!;
  };
  for (const hit of found) twinsOf(hit).push(hit);
  const isFirst = (hit: (typeof found)[number]) => twinsOf(hit)[0] === hit;
  const shown = new Set([...found.filter(isFirst), ...found.filter((hit) => !isFirst(hit))].slice(0, limit));
  const best = found.filter((hit) => shown.has(hit));
  const names = namesOfFiles(best.map((hit) => hit.path), map.files);
  return best.map((hit) => {
    const { kind, path, title, line } = hit;
    if (kind !== "function") return { kind, path, title, where: path };
    const same = twinsOf(hit), file = names.get(path)!;
    // On a phone, the end can be cut off. So what sets this row apart comes first: the line, or the file when it's the only one.
    const where = same.length === 1 ? file : same.filter((twin) => shown.has(twin)).length === 1 ? `${file}, ${same.length} times` : `line ${line} in ${file}`;
    return { kind, path, title, line, where };
  });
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
