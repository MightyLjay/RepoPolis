// Builds the map data for the city: files (buildings), districts (neighbourhoods) and
// edges (roads between files that use each other).
import { languageOf } from "./languages.ts";
import type { ImportParser } from "./parser.ts";
import { Resolver } from "./resolve.ts";
import type { District, Edge, RepoFile, RepoMap, SourceFile } from "./types.ts";

export interface AnalyzeInput {
  repo: RepoMap["repo"];
  files: SourceFile[];
  skipped: number;
  truncated: boolean;
}

export async function buildRepoMap(input: AnalyzeInput, parser: ImportParser): Promise<RepoMap> {
  const sources = [...input.files].sort((a, b) => a.path.localeCompare(b.path));
  const resolver = new Resolver(sources.map((f) => f.path));

  const files: RepoFile[] = [];
  const edgeKeys = new Set<string>();
  const edges: Edge[] = [];

  for (const src of sources) {
    const language = languageOf(src.path);
    const { specs, parsedBy } = await parser.extractImports(language, src.content);
    const external = new Set<string>();

    for (const spec of specs) {
      const r = resolver.resolve(language, spec, src.path);
      if (!r) continue;
      if (r.kind === "external") {
        external.add(r.name);
        continue;
      }
      if (r.to === src.path) continue;
      const key = `${src.path}\u0000${r.to}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push({ from: src.path, to: r.to, kind: r.kind });
    }

    files.push({
      path: src.path,
      language,
      lines: countLines(src.content),
      bytes: src.bytes,
      district: "",
      parsedBy,
      imports: specs.filter((s) => !s.startsWith("mod:")),
      external: [...external].sort(),
      importedBy: 0,
    });
  }

  // Busy roads: how many files lead to each file.
  const byPath = new Map(files.map((f) => [f.path, f]));
  for (const e of edges) if (e.kind === "file") byPath.get(e.to)!.importedBy++;

  const districts = assignDistricts(files);

  const languages: Record<string, number> = {};
  for (const f of files) languages[f.language] = (languages[f.language] ?? 0) + 1;

  return {
    version: 1,
    repo: input.repo,
    generatedAt: new Date().toISOString(),
    stats: {
      files: files.length,
      parsedFiles: files.filter((f) => f.parsedBy === "tree-sitter").length,
      estimatedFiles: files.filter((f) => f.parsedBy === "regex").length,
      skippedFiles: input.skipped,
      edges: edges.length,
      lines: files.reduce((n, f) => n + f.lines, 0),
      languages: sortCounts(languages),
      truncated: input.truncated,
      parserNote: parser.note(),
    },
    districts,
    files,
    edges,
  };
}

function countLines(text: string): number {
  if (!text) return 0;
  let n = 1;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return text.endsWith("\n") ? n - 1 : n;
}

/**
 * A district is a folder near the top of the repo. Start with each file's first folder,
 * then split any district that holds too much of the repo into its subfolders, so a
 * Java "src/main/java/com/acme" or a monorepo "packages" becomes several neighbourhoods.
 */
function assignDistricts(files: RepoFile[]): District[] {
  const districtAt = (path: string, d: number) => {
    const parts = path.split("/");
    if (parts.length === 1) return "(root)";
    return parts.slice(0, Math.min(d, parts.length - 1)).join("/");
  };

  for (const f of files) f.district = districtAt(f.path, 1);

  const tooBig = Math.max(40, Math.ceil(files.length * 0.35));
  for (let round = 0; round < 6; round++) {
    const counts = new Map<string, RepoFile[]>();
    for (const f of files) {
      const list = counts.get(f.district);
      if (list) list.push(f);
      else counts.set(f.district, [f]);
    }
    let changed = false;
    for (const [district, members] of counts) {
      if (district === "(root)" || members.length <= tooBig) continue;
      const d = district.split("/").length;
      const deeper = members.filter((m) => m.path.split("/").length > d + 1);
      // Only split when the files really spread over several subfolders.
      const subfolders = new Set(deeper.map((m) => districtAt(m.path, d + 1)));
      if (subfolders.size < 2 && deeper.length === members.length) {
        // Everything sits in one subfolder (like src/main/java): step into it.
        for (const m of members) m.district = districtAt(m.path, d + 1);
        changed = true;
        continue;
      }
      if (subfolders.size < 2) continue;
      for (const m of deeper) m.district = districtAt(m.path, d + 1);
      changed = true;
    }
    if (!changed) break;
  }

  const map = new Map<string, District>();
  for (const f of files) {
    let d = map.get(f.district);
    if (!d) {
      d = { path: f.district, label: "", files: 0, lines: 0, languages: {} };
      map.set(f.district, d);
    }
    d.files++;
    d.lines += f.lines;
    d.languages[f.language] = (d.languages[f.language] ?? 0) + 1;
  }
  const districts = [...map.values()];
  for (const d of districts) d.languages = sortCounts(d.languages);
  return districts.sort((a, b) => b.files - a.files || a.path.localeCompare(b.path));
}

function sortCounts(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]));
}
