// Finds files, folders and functions by name while someone types.
import { plainFolderName } from "./city/signs.ts";
import { isSupporting, isTest } from "./files.ts";
import type { RepoMap } from "./types.ts";
import { count, namesOfFiles } from "./words.ts";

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
  const hits: (Omit<SearchHit, "where"> & { score: number; where?: string })[] = [];
  for (const { path, files, label } of foldersOf(map)) {
    const parts = path.split("/"), name = parts.pop()!, parent = parts.join("/");
    const weight = parent && isSupporting(`${parent}/`) ? 0.6 : 1; // "examples" itself counts in full, the folders inside it don't
    // Just after the files that match as well. Of folders with the same name, the one with the most files comes first.
    const named = match(name.toLowerCase()) * 2 - 0.5 + Math.min(0.4, Math.log2(1 + files) / 25);
    if (named > 0) {
      hits.push({ kind: "folder", path, title: `${name}/`, where: `${count(files, "file")}${parent && ` in ${parent}`}`, score: named * weight });
      continue;
    }
    // The name on its green sign, or a longer path: "src/comp", or "docs" for the district "docs/content".
    const sign = label === undefined ? 0 : match(label.toLowerCase()) * 1.5;
    const inPath = query.includes("/") ? match(path.toLowerCase()) : label === undefined ? 0 : Math.max(0, ...parts.map((part) => match(part.toLowerCase())));
    if (sign || inPath) hits.push({ kind: "folder", path, title: label ?? `${name}/`, where: path === "(root)" ? "top folder" : path, score: Math.max(sign, inPath * 1.5) * weight });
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
    if (kind !== "function") return { kind, path, title, where: hit.where ?? path };
    const same = twinsOf(hit), file = names.get(path)!;
    // On a phone, the end can be cut off. So what sets this row apart comes first: the line, or the file when it's the only one.
    const where = same.length === 1 ? file : same.filter((twin) => shown.has(twin)).length === 1 ? `${file}, ${same.length} times` : `line ${line} in ${file}`;
    return { kind, path, title, line, where };
  });
}

interface Folder {
  path: string;
  files: number;
  /** What its sign in the city says. Only a district has one. */
  label?: string;
}

const folders = new WeakMap<RepoMap, Folder[]>();

/** Every district, and every folder inside one. A folder that's split into several districts can't be opened as a whole. */
function foldersOf(map: RepoMap): Folder[] {
  const known = folders.get(map);
  if (known) return known;
  const found = new Map<string, Folder & { in: Set<string> }>();
  for (const { path, district } of map.files) {
    for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) {
      const folder = path.slice(0, at), seen = found.get(folder) ?? { path: folder, files: 0, in: new Set() };
      seen.files++;
      seen.in.add(district);
      found.set(folder, seen);
    }
  }
  const labels = new Map(map.districts.map((d) => [d.path, d.label || plainFolderName(d.path)]));
  const list: Folder[] = [...found.values()].filter((f) => f.in.size === 1 && !labels.has(f.path)).map(({ path, files }) => ({ path, files }));
  list.push(...map.districts.map((d) => ({ path: d.path, files: d.files, label: labels.get(d.path) })));
  folders.set(map, list);
  return list;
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
