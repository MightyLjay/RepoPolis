// Reads the project's own settings files, so imports resolve the way the project's tools would
// resolve them instead of by guessing.
import { dirOf, joinPath, nameOf } from "./paths.ts";
import type { SourceFile } from "./types.ts";

/** One package.json. Monorepos have several, and they import each other by name. */
export interface JsPackage {
  dir: string;
  name: string;
  /** Paths the package says it starts from, e.g. "dist/index.js". Often a build we don't have. */
  entries: string[];
  /** The "exports" setting: which file each "@org/ui/button" style import points to. */
  exports: Record<string, string[]>;
  /** The "imports" setting: private names that start with "#". */
  imports: Record<string, string[]>;
}

/** One tsconfig.json or jsconfig.json, for shortcuts like "@/components". */
export interface TsConfig {
  dir: string;
  baseUrl?: string;
  /** Shortcut pattern → places to look, already relative to the repo. */
  paths: Record<string, string[]>;
}

export interface ProjectConfig {
  packages: Map<string, JsPackage>;
  /** Outside packages that some package.json in the repo depends on, like "react". */
  jsDependencies: Set<string>;
  tsConfigs: TsConfig[];
  /** Go module path → folder, e.g. "github.com/gin-gonic/gin" → "". */
  goModules: Map<string, string>;
  /** What a Go project without a go.mod is called, by its own imports. */
  goName?: string;
  /** Rust crate name → folder. */
  crates: Map<string, string>;
  /** PHP namespace prefix → folders, e.g. "App/" → ["app/"]. */
  phpNamespaces: Map<string, string[]>;
  /** Dart package name → folders, from pubspec.yaml. Two example apps can each have an "api" package. */
  dartPackages: Map<string, string[]>;
  /** Swift module name → folder, from Package.swift. */
  swiftModules: Map<string, string>;
}

export function readProjectConfig(files: SourceFile[]): ProjectConfig {
  const config: ProjectConfig = {
    packages: new Map(), jsDependencies: new Set(), tsConfigs: [], goModules: new Map(), crates: new Map(), phpNamespaces: new Map(), dartPackages: new Map(), swiftModules: new Map(),
  };
  const byPath = new Map(files.map((f) => [f.path, f.content]));

  for (const { path, content } of files) {
    const dir = dirOf(path);
    const name = nameOf(path);
    if (name === "package.json") {
      const json = parseJson(content);
      const pkg = readPackage(dir, json);
      if (pkg && !config.packages.has(pkg.name)) config.packages.set(pkg.name, pkg);
      for (const key of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
        for (const dependency of Object.keys(asObject(json?.[key]))) config.jsDependencies.add(dependency);
      }
    } else if (/^(ts|js)config(\.\w+)?\.json$/.test(name)) {
      const ts = readTsConfig(path, byPath);
      if (ts) config.tsConfigs.push(ts);
    } else if (name === "go.mod") {
      const goModule = /^[ \t]*module[ \t]+"?([^\s"]+)/m.exec(content)?.[1];
      if (goModule) config.goModules.set(goModule, dir);
    } else if (name === "Cargo.toml") {
      const crate = tomlName(content, "lib") ?? tomlName(content, "package"); // a library may have a name of its own
      if (crate) config.crates.set(crate.replaceAll("-", "_"), dir); // code writes my-crate as my_crate
    } else if (name === "pubspec.yaml") {
      const pkg = /^name:\s*["']?([\w]+)/m.exec(content)?.[1];
      if (pkg) config.dartPackages.set(pkg, [...(config.dartPackages.get(pkg) ?? []), dir]);
    } else if (name === "Package.swift") {
      for (const [swiftModule, folder] of swiftTargets(content)) config.swiftModules.set(swiftModule, joinPath(dir, folder));
    } else if (name === "composer.json") {
      const json = parseJson(content);
      for (const key of ["autoload", "autoload-dev"]) {
        for (const [prefix, target] of Object.entries(asObject(asObject(json?.[key])["psr-4"]))) {
          const folders = strings(target).map((t) => joinPath(dir, t));
          config.phpNamespaces.set(prefix.replaceAll("\\", "/"), folders);
        }
      }
    }
  }
  // The nearest settings file wins, so put the deepest folders first.
  config.tsConfigs.sort((a, b) => b.dir.length - a.dir.length);
  if (!config.goModules.size) config.goName = nameOfGoProject(files);
  return config;
}

const GO_IMPORT = /^[ \t]{0,9}(?:import[ \t]{1,9})?(?:[\w.]{1,99}[ \t]{1,9})?"([\w.~-]{1,99}(?:\/[\w.~-]{1,99}){1,30})"[ \t;]{0,9}(?:\/\/|\r?$)/gm;
/** What comes with Go itself has these in front: "net/http", "encoding/json", "log". */
export const WITH_GO = /^(archive|bufio|builtin|bytes|cmp|compress|container|context|crypto|database|debug|embed|encoding|errors|expvar|flag|fmt|go|hash|html|image|index|internal|io|iter|log|maps|math|mime|net|os|path|plugin|reflect|regexp|runtime|slices|sort|strconv|strings|structs|sync|syscall|testing|text|time|unicode|unique|unsafe|weak|C)$/;
const CODE_HOST = /^(github\.com|gitlab\.com|bitbucket\.org)$/;

/**
 * Go projects from before 2018 have no go.mod that says what they're called. Their own imports do: in "github.com/ana/shop/store"
 * and "github.com/ana/shop/views", what stands in front of the folders "store" and "views" is the name of the project.
 */
export function nameOfGoProject(files: SourceFile[]): string | undefined {
  const code = files.filter((f) => f.path.endsWith(".go")), folders = new Set(code.map((f) => dirOf(f.path)).filter(Boolean));
  const names = new Map<string, { ours: number; other: number }>();
  for (const { content } of code) {
    for (const [, spec] of content.matchAll(GO_IMPORT)) {
      const parts = spec.split("/"), hosted = CODE_HOST.test(parts[0]);
      if (WITH_GO.test(parts[0]) || (!hosted && parts[0].includes("."))) continue;
      const long = hosted ? 3 : 1; // the host, the owner and the project
      if (parts.length <= long) continue;
      const name = parts.slice(0, long).join("/"), found = names.get(name) ?? { ours: 0, other: 0 };
      found[folders.has(parts.slice(long).join("/")) ? "ours" : "other"]++;
      names.set(name, found);
    }
  }
  // A library can have a folder with the same name as one of ours, but then its other folders aren't here.
  const [best] = [...names].filter(([, { ours, other }]) => ours > other).sort(([, a], [, b]) => b.ours - a.ours);
  return best?.[0];
}

function readPackage(dir: string, json: Record<string, unknown> | undefined): JsPackage | undefined {
  if (!json || typeof json.name !== "string") return undefined;
  const exports: Record<string, string[]> = {};
  const raw = json.exports;
  if (typeof raw === "string") exports["."] = [raw];
  else {
    const entries = Object.entries(asObject(raw));
    // { "import": "./a.js" } has no "./" keys: the whole object describes the main entry.
    if (entries.length && !entries[0][0].startsWith(".")) exports["."] = targetsIn(raw);
    else for (const [key, value] of entries) exports[key] = targetsIn(value);
  }
  return {
    dir,
    name: json.name,
    entries: [json.source, json.types, json.module, json.main].filter((v): v is string => typeof v === "string"),
    exports,
    imports: Object.fromEntries(Object.entries(asObject(json.imports)).map(([key, value]) => [key, targetsIn(value)])),
  };
}

function readTsConfig(path: string, files: Map<string, string>, depth = 0): TsConfig | undefined {
  const json = parseJson(files.get(path) ?? "");
  if (!json) return undefined;
  const dir = dirOf(path);
  const options = asObject(json.compilerOptions);

  // "extends" copies settings from another file. Only files inside the repo can be followed.
  let parent: TsConfig | undefined;
  for (const other of strings(json.extends)) {
    if (!other.startsWith(".") || depth > 4) continue;
    const target = joinPath(dir, other);
    parent = readTsConfig(files.has(target) ? target : `${target}.json`, files, depth + 1) ?? parent;
  }

  const baseUrl = typeof options.baseUrl === "string" ? joinPath(dir, options.baseUrl) : parent?.baseUrl;
  const paths = options.paths
    ? Object.fromEntries(Object.entries(asObject(options.paths)).map(([key, value]) => [key, strings(value).map((v) => joinPath(baseUrl ?? dir, v))]))
    : (parent?.paths ?? {});
  return { dir, baseUrl, paths };
}

/** The name in one section of a Cargo.toml. */
function tomlName(content: string, section: string): string | undefined {
  const start = new RegExp(`^[ \\t]*\\[${section}\\]`, "m").exec(content);
  if (!start) return undefined;
  const [own] = content.slice(start.index + start[0].length).split(/\n[ \t]*\[/, 1); // up to the next section
  return /^[ \t]*name[ \t]*=[ \t]*"([^"\n]+)"/m.exec(own)?.[1];
}

/** The modules in a Package.swift: .target(name: "Shop", path: "Code/Shop"). Without a path it's Sources/Shop. */
function swiftTargets(content: string): Map<string, string> {
  const targets = new Map<string, string>();
  let read = 0;
  for (const m of content.matchAll(/\.(executableTarget|target|testTarget|macro)\(\s*name:\s*"([^"]+)"/g)) {
    // One inside the target before it says what that target needs, and never has a path. Skipping it also keeps
    // a file made of thousands of unclosed ".target(" from being read thousands of times over.
    if (m.index < read) continue;
    // Read up to the closing bracket, leaving out brackets inside it: a dependency can have a path too.
    const own: string[] = [];
    let i = m.index + m[1].length + 2, from = i, depth = 1;
    for (; i < content.length && i < m.index + 5000 && depth > 0; i++) {
      // Brackets in comments and strings are only text: "// needs Foundation (for URL" mustn't count.
      const text = endOfText(content, i);
      if (text >= 0) {
        i = text;
        continue;
      }
      if (content[i] === "(") {
        if (depth === 1) own.push(content.slice(from, i));
        depth++;
      } else if (content[i] === ")") {
        depth--;
        if (depth === 0) own.push(content.slice(from, i));
        if (depth === 1) from = i + 1;
      }
    }
    if (depth === 1) own.push(content.slice(from, i)); // stopped at the end of the file, or after 5000 letters
    read = i;
    const path = /\bpath:\s*"([^"]+)"/.exec(own.join(""))?.[1];
    // .target(name: "Shop") also appears where another target says it needs Shop. That one never has a path.
    if (path || !targets.has(m[2])) targets.set(m[2], path ?? `${m[1] === "testTarget" ? "Tests" : "Sources"}/${m[2]}`);
  }
  return targets;
}

/** Where a Swift comment or string that starts at `i` ends (its last letter), or -1 when none starts there. */
function endOfText(content: string, i: number): number {
  if (content[i] !== "/" && content[i] !== '"') return -1; // most letters, so answered first
  const close = (end: string, from: number) => {
    const at = content.indexOf(end, from);
    return at < 0 ? content.length : at + end.length - 1;
  };
  if (content.startsWith("//", i)) return close("\n", i + 2);
  if (content.startsWith("/*", i)) return close("*/", i + 2);
  if (content.startsWith('"""', i)) return close('"""', i + 3);
  if (content[i] !== '"') return -1;
  let at = i;
  do at = content.indexOf('"', at + 1);
  while (at > 0 && content[at - 1] === "\\"); // \" is a quote inside the string
  return at < 0 ? content.length : at;
}

/** JSON that may contain comments and trailing commas, as tsconfig files usually do. */
export function parseJson(text: string): Record<string, unknown> | undefined {
  // Match strings first so that "//" inside "https://..." isn't taken for a comment.
  const clean = text
    .replace(/("(?:\\.|[^"\\])*"?)|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, (_, string) => string ?? "")
    .replace(/("(?:\\.|[^"\\])*"?)|,(?=\s{0,200}[}\]])/g, (_, string) => string ?? "");
  try {
    return asObject(JSON.parse(clean));
  } catch {
    return undefined;
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Where code runs when it gets a file of its own instead of the usual one: React has one for server components, others one for Deno. */
const SOMEWHERE_ELSE = new Set(["react-server", "react-native", "worker", "workerd", "worklet", "deno", "bun", "edge", "edge-light", "edge-routine", "netlify", "electron", "browser"]);

/** The files that an entry of "exports" can lead to, the usual one first. */
function targetsIn(value: unknown): string[] {
  const usual: string[] = [], other: string[] = [];
  const walk = (it: unknown, into: string[]) => {
    if (typeof it === "string") into.push(it);
    else if (it && typeof it === "object") for (const [when, target] of Object.entries(it)) walk(target, SOMEWHERE_ELSE.has(when) ? other : into);
  };
  walk(value, usual);
  return [...usual, ...other];
}

/** Every string inside a value, however deeply it's nested in lists and objects. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}
