// Builds the map data for the city: files (buildings), districts (neighbourhoods) and
// edges (roads between files that use each other).
import { AutoImports } from "./auto-imports.ts";
import { isSupporting, isTest, mediaKind, type LeftOut } from "./files.ts";
import { mayBeLeftOut } from "./folders.ts";
import { languageOf, writtenIn } from "./languages.ts";
import { NameIndex, goAliases, type ReadFile, type ImportedFolder } from "./names.ts";
import type { CodeParser } from "./parser.ts";
import { openingWords } from "./opening.ts";
import { Games, type UnityCodes } from "./games.ts";
import { firstInExamples, runInReadme, stepsIn } from "./readme.ts";
import { Requests } from "./requests.ts";
import { Resolver } from "./resolve.ts";
import { classesInWebXml, gapsOf, javaOnPage, pagesInWebXml } from "./java-web.ts";
import { drawnBeside, isMade, libraryIn, madeFromSass } from "./made.ts";
import { codeOnPage, PagesByName } from "./pages-by-name.ts";
import { LoadedByName } from "./php-by-name.ts";
import { PartsOfPages } from "./php-pages.ts";
import { VisualBasic } from "./visual-basic.ts";
import { onScreen } from "./screens.ts";
import { savesInProgram } from "./sql.ts";
import { fromFlutter } from "./platforms.ts";
import { starterOf } from "./starter-readmes.ts";
import { starterTestOf } from "./starter-tests.ts";
import { drawsWithReact } from "./symbols.ts";
import type { District, Edge, RepoFile, RepoMap, SourceFile } from "./types.ts";
import { isReadme, nameOfFile } from "./words.ts";

export interface AnalyzeInput {
  repo: RepoMap["repo"];
  files: SourceFile[];
  skipped: number;
  /** How many files didn't fit on the map. */
  tooMany?: number;
  /** Files that weren't read. The ones a page links to still get a building. */
  leftOut?: LeftOut[];
  /** What the project keeps out of its downloads (see kept-out.ts). */
  keptOut?: string[];
  /** In a game made with Unity, the files by the code that its scenes use for them. */
  codes?: UnityCodes;
}

/**
 * A huge project can take minutes to read closely, and the server has to answer within one. When this time is up,
 * the other files are only searched for words that look like imports. After SEARCHING_MS more they aren't opened at all.
 */
const READING_MS = 25_000;
const SEARCHING_MS = 8_000;

/**
 * Which files to read first, the lowest number first: the project's own code, then its tests and documents. A library
 * can have hundreds of pages made from its comments in a folder "docs". Once they took all the time, and its code got none.
 */
const turnOf = ({ path }: SourceFile) => (isSupporting(path) ? 2 : 0) + (languageOf(path) === "html" ? 1 : 0);

/** What a file does when someone runs it, and not when another file uses it. */
/** In Rust the tests of a file often stand in the file itself: `#[cfg(test)]` and then `mod tests { … }`. */
const HOLDS_TESTS = /^[ \t]*#\[cfg\((?:all\()?test\b[^\n]*\n(?:[ \t]*#\[[^\n]*\n){0,4}[ \t]*(?:pub(?:\(\w+\))? )?mod \w+ ?\{/m;
export const holdsTests = (language: string, code: string) => language === "rust" && HOLDS_TESTS.test(code);
const SAYS_HOW_IT_STARTS: Record<string, RegExp> = { python: /^if[ \t(]+__name__[ \t]*==[ \t]*["']__main__["']/m, ruby: /^if[ \t(]+__FILE__[ \t]*==[ \t]*\$(?:0|PROGRAM_NAME)\b/m };

/** Hears now and then how many files have been read, out of how many. */
export type OnRead = (read: number, of: number) => void;

export async function buildRepoMap(input: AnalyzeInput, parser: CodeParser, readingMs = READING_MS, onRead?: OnRead): Promise<RepoMap> {
  const sources = [...input.files].sort((a, b) => a.path.localeCompare(b.path));
  const resolver = new Resolver(sources);
  const leftOut = new Map((input.leftOut ?? []).map((f) => [f.path, f]));
  const spare = leftOut.size ? new Resolver([...leftOut.keys()].map((path) => ({ path, content: "", bytes: 0 }))) : null;

  // Read every file first: some roads depend on what the other files contain.
  const read: ReadFile[] = [];
  // The same text in the same language uses the same names, so a copy of a file isn't read again. The pages made from
  // a library's comments are often there twice, and together they can be more than all of its code.
  const known = new Map<string, Map<string, ReadFile["refs"]>>();
  const start = Date.now();
  let pause = start;
  let hurried = 0;
  let unopened = 0;
  for (const source of [...sources].sort((a, b) => turnOf(a) - turnOf(b))) {
    const language = writtenIn(source.path, source.content);
    const alike = known.get(language) ?? new Map<string, ReadFile["refs"]>();
    known.set(language, alike);
    const same = alike.get(source.content);
    if (same) {
      read.push({ source, language, refs: same });
      continue;
    }
    const spent = Date.now() - start;
    if (spent > readingMs + SEARCHING_MS) {
      read.push({ source, language, refs: { imports: [], urls: [], parsedBy: "none" } });
      if (!mediaKind(source.path)) unopened++;
      continue;
    }
    const quick = spent >= readingMs;
    // Reading never really waits for anything, so without a pause other visitors would have to wait for all of it.
    if (Date.now() - pause > 50) {
      onRead?.(read.length, sources.length);
      await new Promise((resume) => setTimeout(resume));
      pause = Date.now();
    }
    const refs = await parser.read(language, source.content, quick);
    if (!quick) alike.set(source.content, refs);
    else if (refs.parsedBy === "regex") hurried++;
    read.push({ source, language, refs });
  }
  read.sort((a, b) => a.source.path.localeCompare(b.source.path));
  const many = (n: number) => n.toLocaleString("en");
  const tooBig = hurried > 0 && `This project is so big that ${many(hurried)} files were only searched quickly. Their roads are estimates.`;
  const tooLate = unopened > 0 && `There was no time left for ${many(unopened)} files, so they have no roads.`;
  const names = new NameIndex(read);
  const unsaid = new AutoImports(read);
  const games = new Games(sources, input.codes);
  const pages = new PagesByName(sources), loads = new LoadedByName(sources), basic = new VisualBasic(sources), parts = new PartsOfPages(read, resolver), requests = new Requests(read, resolver);

  const files: RepoFile[] = [];
  const edges: Edge[] = [];
  for (const file of read) {
    const found = findRoads(file, resolver, names, unsaid, spare, games, pages, loads, basic, parts, requests);
    edges.push(...found.roads);
    const { source, language, refs } = file;
    const library = libraryIn(source.path, source.content, input.repo);
    const about = openingWords(source.path, source.content, refs.symbols), seen = onScreen(source.path, language, source.content) ?? basic.onScreen(source.path);
    const starter = isReadme(source) ? starterOf(source.content, input.repo) : isTest(source.path) ? starterTestOf(source.path, source.content, input.repo) : undefined;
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
      ...(about ? { about } : {}),
      ...(starter ? { starter } : {}),
      ...(language === "javascript" && drawsWithReact(source.path, source.content) ? { draws: true } : {}),
      ...(seen ? { onScreen: seen } : {}),
      ...(SAYS_HOW_IT_STARTS[language]?.test(source.content) || basic.opens(source.path) ? { starts: true } : {}),
      ...(holdsTests(language, source.content) ? { tests: true } : {}),
      ...(library || isMade(source.path, source.content, input.repo.name) ? { made: true } : {}),
      ...(library ? { library } : {}),
      ...(refs.symbols ? { symbols: refs.symbols } : {}),
      ...(found.broken.size ? { broken: [...found.broken] } : {}),
    });
  }

  for (const file of [...madeFromSass(files), ...drawnBeside(files)]) file.made = true;
  for (const file of fromFlutter(files)) Object.assign(file, { made: true, starter: file.starter ?? "Flutter" });

  const byPath = new Map(files.map((f) => [f.path, f]));
  for (const { to } of edges) {
    const extra = leftOut.get(to);
    if (!extra || byPath.has(to)) continue;
    const file: RepoFile = { path: to, language: languageOf(to), lines: 0, bytes: extra.size, district: "", parsedBy: "none", imports: [], external: [], importedBy: 0, unread: true };
    byPath.set(to, file);
    files.push(file);
  }
  if (files.length > read.length) files.sort((a, b) => a.path.localeCompare(b.path));

  const linked = new Set(edges.filter((e) => e.type === "link").map((e) => e.to));
  for (const { source, language } of read) {
    const file = byPath.get(source.path)!, web = language === "php" ? parts.onTheWeb(file, source.content, linked.has(file.path)) : undefined;
    if (web) file.web = web;
    const saves = file.made || file.parsedBy === "none" ? undefined : savesInProgram(language, source.content);
    if (saves) file.saves = saves;
    if (requests.answering.has(file.path)) file.answers = true;
  }

  // Busy roads: how many files lead to each file.
  // A page that asks a server for something doesn't use its code.
  for (const e of edges) if (e.kind === "file" && !e.asks) byPath.get(e.to)!.importedBy++;

  for (const { source } of read) {
    const scene = byPath.get(games.firstScene(source) ?? "");
    if (scene) scene.opensGame = true;
    if (!isReadme(source)) continue;
    const begins = firstInExamples(source.content, files, input.repo.name), runs = runInReadme(source.content, source.path.slice(0, source.path.lastIndexOf("/") + 1), files);
    if (begins) byPath.get(source.path)!.begins = begins;
    if (runs) byPath.get(source.path)!.runs = runs;
    if (stepsIn(source.content) >= 0) byPath.get(source.path)!.setsUp = true;
  }

  const districts = assignDistricts(files);

  const languages: Record<string, number> = {};
  for (const f of files) languages[f.language] = (languages[f.language] ?? 0) + 1;

  return {
    version: 1,
    repo: input.repo,
    generatedAt: new Date().toISOString(),
    stats: {
      files: files.length,
      parsedFiles: files.filter((f) => f.parsedBy === "tree-sitter" || f.parsedBy === "lines").length,
      estimatedFiles: files.filter((f) => f.parsedBy === "regex").length,
      skippedFiles: Math.max(0, input.skipped - (files.length - read.length)),
      edges: edges.length,
      lines: files.reduce((n, f) => n + f.lines, 0),
      languages: sortCounts(languages),
      truncated: (input.tooMany ?? 0) > 0,
      ...(input.tooMany ? { notMapped: input.tooMany } : {}),
      ...(input.keptOut?.length ? { keptOut: input.keptOut } : {}),
      ...(hurried || unopened ? { hurried: hurried + unopened } : {}),
      parserNote: [parser.note(), tooBig, tooLate].filter(Boolean).join(" ") || undefined,
    },
    districts,
    files,
    edges,
  };
}

/** Works out where one file's roads lead, which outside packages it uses, and which addresses are broken. */
function findRoads(file: ReadFile, resolver: Resolver, names: NameIndex, unsaid: AutoImports, spare: Resolver | null, games: Games, pages: PagesByName, loads: LoadedByName, basic: VisualBasic, parts: PartsOfPages, requests: Requests) {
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
  const folders: ImportedFolder[] = [];
  /** Files found by matching a name an import gives. They're estimates, so they wait until the exact roads are in. */
  const declaring: string[] = [];
  const aliases = language === "go" ? goAliases(source.content) : undefined;
  const java = javaOnPage(source), onPage = java ? { language: "java", code: java.code } : codeOnPage(source, gapsOf);
  const specs = [...refs.imports.map((spec) => [language, spec]), ...[...(java?.imports ?? []), ...classesInWebXml(source)].map((spec) => ["java", spec])];
  for (const [language, spec] of specs) {
    // A page's own code can import a library that we left out, like "./vendor/three.module.min.js".
    const r = resolver.resolve(language, spec, source.path) ?? (/^[./]/.test(spec) ? spare?.url(spec, source.path) : null);
    if (!r) continue;
    if (r.kind === "external") external.add(r.name);
    else if (r.kind === "file") addRoad(r.to, "file", false, refs.parsedBy === "regex");
    else {
      // The import names a class in this folder, and only one file declares it. That's a match of names.
      const match = r.name && [r.to, ...(r.also ?? [])].map((dir) => names.find(language, dir, r.name!)).find(Boolean);
      if (match) declaring.push(match);
      else folders.push({ dir: r.to, alias: aliases?.get(spec) ?? shortName(language, spec, r.to), also: r.also });
    }
  }

  for (const { to, link } of [...pages.usedBy(source, refs.symbols), ...loads.usedBy(source), ...basic.usedBy(source)]) addRoad(to, "file", link, true);
  // Exact addresses come before guesses, so a road found both ways isn't marked as an estimate.
  const places = parts.placesOf(source.path);
  for (const ref of refs.urls) {
    const onPage = places.map((page) => (ref.view ? null : resolver.url(ref.url, page, ref.guess))).find(Boolean);
    const r = onPage ?? (ref.view ? resolver.view(ref.url, source.path, ref.view) : resolver.url(ref.url, source.path, ref.guess)) ?? (java && !ref.guess ? resolver.url(ref.url, source.path, true) : null) ?? (ref.guess ? null : spare?.url(ref.url, source.path));
    if (r?.kind === "external") {
      // A link to another website isn't something this project uses, but a script or font from one is.
      if (!ref.link && !ref.guess) external.add(r.name);
    } else if (r) addRoad(r.to, r.kind, ref.link, ref.estimated);
    else if (!ref.estimated && refs.parsedBy === "tree-sitter" && looksBroken(ref.url)) broken.add(ref.url);
  }

  // Thymeleaf's pages name a file twice: `<img src="../logo.png" th:src="@{/logo.png}">`. The first is only for looking at the page without a server.
  if (broken.size && /\bth:(href|src)=/.test(source.content)) for (const url of broken) if ([...roads.keys()].some((to) => nameOfFile(to) === nameOfFile(url.split(/[?#]/)[0]))) broken.delete(url);
  if (language === "html" || language === "javascript") for (const to of resolver.servletsAsked(source)) addRoad(to, "file", true, true);
  for (const page of pagesInWebXml(source)) {
    const r = resolver.url(page, source.path, true);
    if (r?.kind === "file") addRoad(r.to, "file", true, true);
  }
  for (const { to, estimated } of games.usedBy(source)) addRoad(to, "file", false, estimated);
  for (const to of [...declaring, ...unsaid.filesUsedBy(file)]) addRoad(to, "file", false, true);
  const narrowed = new Set<string>();
  for (const { to, folder } of names.filesUsedBy(onPage ? { ...file, language: onPage.language, source: { ...source, content: onPage.code } } : file, folders, external)) {
    addRoad(to, "file", false, true);
    if (folder !== undefined) narrowed.add(folder);
  }
  for (const to of requests.askedBy(file)) {
    addRoad(to, "file", true, true);
    const road = roads.get(to);
    if (road?.type === "link") road.asks = true;
  }
  // Keep the road to the whole folder only when we couldn't tell which files in it are used.
  const reaches = (dir: string) => narrowed.has(dir) || (dir !== "" && [...roads.keys()].some((to) => to.startsWith(`${dir}/`)));
  for (const { dir } of folders) if (!reaches(dir)) addRoad(dir || "(root)", "folder", false, refs.parsedBy === "regex");

  return { roads: roads.values(), external, broken };
}

/** True for an address like "images/logo.png" that names a file we'd have on the map if it existed. */
function looksBroken(url: string): boolean {
  const path = url.split(/[?#]/)[0];
  // "@scope/package/style.css" comes from an installed package.
  // ASP.NET makes "Shop.styles.css" and "_framework/" when it builds the site, and fetches what's in "lib" by itself.
  // A name like "application-3215…86f7cd7.js" is made by Rails.
  if (/^[a-z][\w+.-]*:|^\/\/|^@[\w-]+\/|[{}<>$]|^(~?\/)?_(content|framework)\/|\.styles\.css$|-[\da-f]{32,}\.\w+$|^~\/(.+\/)?lib\//i.test(path) || !/\.(html?|css|js|png|jpe?g|gif|svg|webp|ico|mp4|webm|mp3|woff2?|ttf)$/i.test(path)) return false;
  return !mayBeLeftOut(path.replace(/^[./]+/, "")); // we leave these off the map ourselves, so we can't tell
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
  // A sign names a folder by its path. In a game, "scripts" holds the game itself, and "models" holds things to look at.
  // Most of those are left out of the map, so only their colours can be there.
  const isGame = files.some((f) => /(^|\/)project\.godot$|\.(unity|tscn)$/.test(f.path));
  for (const d of districts) {
    if (d.languages.gdscript && /(^|\/)scripts?$/i.test(d.path)) d.label = "Game code";
    if (isGame && /(^|\/)models?$/i.test(d.path) && Object.keys(d.languages).every((l) => /^(other|image|text|markdown)$/.test(l))) d.label = "3D models";
  }
  return districts.sort((a, b) => b.files - a.files || a.path.localeCompare(b.path));
}

function sortCounts(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]));
}

/**
 * What code calls an imported folder: its last part. In Go, ".../echo/v4" is still called echo, because v4 is
 * only the module's version. A folder that really is called v1, like api/v1, is the v1 package.
 */
function shortName(language: string, spec: string, dir: string): string {
  const last = spec.split("/").pop()!;
  const version = language === "go" && /^v\d+$/.test(last) && dir.split("/").pop() !== last;
  return version ? spec.split("/").at(-2) ?? last : last;
}
