// Finds files, folders and functions by name while someone types.
import type { RepoMap } from "./types.ts";

export interface SearchHit {
  kind: "file" | "folder" | "function";
  /** File or folder path. For a function, the file it's in. */
  path: string;
  /** What to show in bold: the file name, folder or function. */
  title: string;
  line?: number;
  score: number;
}

export function searchMap(map: RepoMap, text: string, limit = 8): SearchHit[] {
  const query = text.trim().toLowerCase();
  if (!query) return [];
  const hits: SearchHit[] = [];
  for (const d of map.districts) {
    const score = match(d.path.toLowerCase(), query) || (d.label && match(d.label.toLowerCase(), query));
    if (score) hits.push({ kind: "folder", path: d.path, title: d.label || d.path, score: score + 2 });
  }
  for (const f of map.files) {
    const name = f.path.split("/").pop()!;
    // A match in the file's name says more than one somewhere in its path. Busy files break ties.
    const score = match(name.toLowerCase(), query) * 2 || match(f.path.toLowerCase(), query);
    if (score) hits.push({ kind: "file", path: f.path, title: name, score: score + Math.min(5, Math.log2(1 + f.importedBy)) });
    if (query.length < 2) continue;
    for (const s of f.symbols ?? []) {
      const found = match(s.name.toLowerCase(), query);
      if (found) hits.push({ kind: "function", path: f.path, title: s.in ? `${s.in}.${s.name}` : s.name, line: s.line, score: found * 1.6 });
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.path.length - b.path.length).slice(0, limit);
}

/** 0 = no match. Exact names score highest, then beginnings, then the start of a word, then anywhere. */
function match(text: string, query: string): number {
  if (text === query || text.replace(/\.[^.]+$/, "") === query) return 20;
  if (text.startsWith(query)) return 14;
  const at = text.indexOf(query);
  if (at === -1) return 0;
  return /[\W_]/.test(text[at - 1]) ? 10 : 6;
}
