// Builds the map data for the city: files (buildings), districts (neighbourhoods) and
// edges (roads between files that use each other).
import { mediaKind, shouldSkip, type LeftOut } from "./files.ts";
import { languageOf } from "./languages.ts";
import { NameIndex, goAliases, type ReadFile } from "./names.ts";
import type { CodeParser } from "./parser.ts";
import { Resolver } from "./resolve.ts";
import type { District, Edge, RepoFile, RepoMap, SourceFile } from "./types.ts";

export interface AnalyzeInput {
  repo: RepoMap["repo"];
  files: SourceFile[];
  skipped: number;
  truncated: boolean;
  /** Files that weren't read. The ones a page links to still get a building. */
  leftOut?: LeftOut[];
}

export async function buildRepoMap(input: AnalyzeInput, parser: CodeParser): Promise<RepoMap> {
  const sources = [...input.files].sort((a, b) => a.path.localeCompare(b.path));
  const resolver = new Resolver(sources);
  const leftOut = new Map((input.leftOut ?? []).map((f) => [f.path, f]));
  const spare = leftOut.size ? new Resolver([...leftOut.keys()].map((path) => ({ path, content: "", bytes: 0 }))) : null;

  // Read every file first: some roads depend on what the other files contain.
  const read: ReadFile[] = [];
  for (const source of sources) {
    const language = languageOf(source.path);
    read.push({ source, language, refs: await parser.read(language, source.content) });
  }
  const names = new NameIndex(read);

  const files: RepoFile[] = [];
  const edges: Edge[] = [];
  for (const file of read) {
    const found = findRoads(file, resolver, names, spare);
    edges.push(...found.roads);
    const { source, language, refs } = file;
    files.push({
      path: source.path,
      language,
      lines: countLines(source.content),
      bytes: source.bytes,
      district: "",
      parsedBy: refs.parsedBy,
      imports: [...new Set([...refs.imports.filter((s) => !s.startsWith("mod:")), ...refs.urls.filter((u) => !u.link && !u.guess).map((u) => u.url)])],
      external: [...found.external].sort(),
      importedBy: 0,
      ...(refs.symbols ? { symbols: refs.symbols } : {}),
      ...(found.broken.size ? { broken: [...found.broken] } : {}),
    });
  }

  const byPath = new Map(files.map((f) => [f.path, f]));
  for (const { to } of edges) {
    const extra = leftOut.get(to);
    if (!extra || byPath.has(to)) continue;
    const file: RepoFile = { path: to, language: languageOf(to), lines: 0, bytes: extra.size, district: "", parsedBy: "none", imports: [], external: [], importedBy: 0, unread: true };
    byPath.set(to, file);
    files.push(file);
  }
  if (files.length > read.length) files.sort((a, b) => a.path.localeCompare(b.path));

  // Busy roads: how many files lead to each file.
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
      skippedFiles: Math.max(0, input.skipped - (files.length - read.length)),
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

/** Works out where one file's roads lead, which outside packages it uses, and which addresses are broken. */
function findRoads(file: ReadFile, resolver: Resolver, names: NameIndex, spare: Resolver | null) {
  const { source, language, refs } = file;
  const roads = new Map<string, Edge>();
  const external = new Set<string>();
  const broken = new Set<string>();

  const addRoad = (to: string, kind: Edge["kind"], link: boolean, estimated: boolean) => {
    if (to === source.path || roads.has(to)) return;
    const type = kind === "file" && mediaKind(to) ? "media" : link ? "link" : "import";
    roads.set(to, { from: source.path, to, kind, type, estimated });
  };

  // Folders imported as a whole (Go, Java's a.b.*). The names used from them show which files matter.
  const folders: { dir: string; alias: string }[] = [];
  const aliases = language === "go" ? goAliases(source.content) : undefined;
  for (const spec of refs.imports) {
    // A page's own code can import a library that we left out, like "./vendor/three.module.min.js".
    const r = resolver.resolve(language, spec, source.path) ?? (/^[./]/.test(spec) ? spare?.url(spec, source.path) : null);
    if (!r) continue;
    if (r.kind === "external") external.add(r.name);
    else if (r.kind === "file") addRoad(r.to, "file", false, refs.parsedBy === "regex");
    else {
      const exact = r.name && names.find(language, r.to, r.name);
      if (exact) addRoad(exact, "file", false, false);
      else folders.push({ dir: r.to, alias: aliases?.get(spec) ?? spec.split("/").pop()! });
    }
  }

  // Exact addresses come before guesses, so a road found both ways isn't marked as an estimate.
  for (const ref of refs.urls) {
    const r = resolver.url(ref.url, source.path, ref.guess) ?? (ref.guess ? null : spare?.url(ref.url, source.path));
    if (r?.kind === "external") {
      // A link to another website isn't something this project uses, but a script or font from one is.
      if (!ref.link && !ref.guess) external.add(r.name);
    } else if (r) addRoad(r.to, r.kind, ref.link, ref.estimated);
    else if (!ref.estimated && refs.parsedBy === "tree-sitter" && looksBroken(ref.url)) broken.add(ref.url);
  }

  const narrowed = new Set<string>();
  for (const { to, folder } of names.filesUsedBy(file, folders, external)) {
    addRoad(to, "file", false, true);
    if (folder !== undefined) narrowed.add(folder);
  }
  // Keep the road to the whole folder only when we couldn't tell which files in it are used.
  for (const { dir } of folders) if (!narrowed.has(dir)) addRoad(dir || "(root)", "folder", false, refs.parsedBy === "regex");

  return { roads: roads.values(), external, broken };
}

/** True for an address like "images/logo.png" that names a file we'd have on the map if it existed. */
function looksBroken(url: string): boolean {
  const path = url.split(/[?#]/)[0];
  if (/^[a-z][\w+.-]*:|^\/\/|[{}<>$]/i.test(path) || !/\.(html?|css|js|png|jpe?g|gif|svg|webp|ico|mp4|webm|mp3|woff2?|ttf)$/i.test(path)) return false;
  return !shouldSkip(path.replace(/^[./]+/, ""), 0); // we leave these off the map ourselves, so we can't tell
}

function countLines(text: string): number {
  if (text.includes("\0")) return 0; // not text, whatever its name says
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
