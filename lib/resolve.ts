// Turns an import string like "../utils" or "app.models" into a file in the repo,
// a folder in the repo, or the name of an outside package.
import { answers, askedFor, isForJava, servletsIn, type Answering } from "./java-web.ts";
import { closest, dirOf, joinPath, nameOf } from "./paths.ts";
import { readProjectConfig, WITH_GO, type JsPackage, type ProjectConfig } from "./project.ts";
import { platformFit, sourceSetOf } from "./source-sets.ts";
import type { SourceFile } from "./types.ts";
import { SPRING_PAGES } from "./urls.ts";

export type Resolution =
  | { kind: "file"; to: string }
  /**
   * `name` is set when the import names one thing inside the folder, so it can be narrowed to a file.
   * `also` lists folders with the same package for other platforms, best first.
   */
  | { kind: "folder"; to: string; name?: string; also?: string[] }
  | { kind: "external"; name: string }
  | null; // looked local but isn't in the repo

/** Folders that often hold a website's files without being part of the address. The last ones are for Java (Maven, Eclipse, MyEclipse and NetBeans) and ASP.NET. */
const SITE_FOLDERS = ["", "public/", "static/", "assets/", "src/", "templates/", "views/", "webapp/", "WebContent/", "WebRoot/", "web/", "wwwroot/"];

const VIEW_ENDINGS = ["", ".ejs", ".pug", ".jade", ".hbs", ".handlebars", ".njk", ".html", ".blade.php", ".html.twig", ".twig", ".liquid", ".php", ".phtml", ".vue", ".jsx", ".tsx", ".svelte"];
const SPRING_ENDINGS = [".html", ".jsp", ".ftl", ".ftlh", ".mustache", ".hbs"];

/** `view("cart")` can't mean "app/cart.js", only a page. */
const IS_VIEW = /\.(ejs|pug|jade|hbs|handlebars|njk|html|php|phtml|twig|liquid|vue|jsx|tsx|svelte)$/;

const JS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".vue", ".svelte", ".astro", ".json", ".d.ts", ".d.mts", ".d.cts"];

const TYPES_ONLY = /\.d\.[cm]?ts$/;

/** Node's own modules, which code can import without "node:" in front and no package.json ever lists. */
const NODE_BUILTINS = new Set([
  "assert", "async_hooks", "buffer", "child_process", "cluster", "console", "constants", "crypto", "dgram", "diagnostics_channel",
  "dns", "domain", "events", "fs", "http", "http2", "https", "inspector", "module", "net", "os", "path", "perf_hooks", "process",
  "punycode", "querystring", "readline", "repl", "stream", "string_decoder", "sys", "timers", "tls", "trace_events", "tty", "url",
  "util", "v8", "vm", "wasi", "worker_threads", "zlib",
]);

export class Resolver {
  private files: Set<string>;
  private dirs = new Set<string>();
  private suffix = new Map<string, string[]>();
  private lowerSuffix = new Map<string, string[]>();
  private dirSuffix = new Map<string, string[]>();

  private config: ProjectConfig;
  private sources: SourceFile[];
  private answering?: Answering;
  private namespaces?: Map<string, string>;
  /** Every start of one of our namespaces: "Acme" and "Acme.Shop" for "Acme.Shop.Data". */
  private namespaceStarts?: Set<string>;
  /** The names that programs in Visual Basic give to their own code. */
  private ownBasic?: Set<string>;

  constructor(sources: SourceFile[]) {
    this.sources = sources;
    const paths = sources.map((f) => f.path);
    this.config = readProjectConfig(sources);
    this.files = new Set(paths);
    for (const p of paths) {
      const parts = p.split("/");
      for (let i = 0; i < parts.length; i++) {
        const key = parts.slice(i).join("/");
        push(this.suffix, key, p);
        push(this.lowerSuffix, key.toLowerCase(), p);
      }
      for (let d = 1; d < parts.length; d++) {
        const dir = parts.slice(0, d).join("/");
        if (this.dirs.has(dir)) continue;
        this.dirs.add(dir);
        const dparts = dir.split("/");
        for (let i = 0; i < dparts.length; i++) push(this.dirSuffix, dparts.slice(i).join("/"), dir);
      }
    }
  }

  resolve(language: string, spec: string, from: string): Resolution {
    if (!spec) return null;
    switch (language) {
      case "javascript":
      case "typescript":
      case "tsx":
      case "vue":
      case "svelte":
      case "astro":
      case "html": // code inside <script> tags
        return this.js(spec, from);
      case "python":
        return this.python(spec, from);
      case "go":
        return this.go(spec, from);
      case "java":
      case "kotlin":
      case "scala":
        return this.jvm(spec, from);
      case "rust":
        return this.rust(spec, from);
      case "ruby":
        return this.ruby(spec, from);
      case "c":
      case "cpp":
        return this.cFamily(spec, from);
      case "c_sharp":
        return this.cSharp(spec);
      case "visual_basic":
        return this.visualBasic(spec);
      case "php":
        return this.php(spec, from);
      case "dart":
        return this.dart(spec, from);
      case "swift":
        return this.swift(spec);
      case "css":
      case "scss":
      case "less":
        return this.style(spec, from);
      default:
        return this.generic(spec, from);
    }
  }

  // ---------- languages ----------

  private js(spec: string, from: string): Resolution {
    const clean = spec.split(/[?#]/)[0] || spec; // "#name" is a private import, not an address
    /** `folders` are the bases that may also lead to a folder with no file to start from. */
    const local = (bases: string[], folders = bases): Resolution => {
      // A road should lead to the code. The file with only its types is for when there's nothing else.
      for (const typesToo of [false, true]) {
        for (const base of bases) {
          const hit = base ? this.firstFile(jsCandidates(base).filter((path) => typesToo || !TYPES_ONLY.test(path))) : undefined;
          if (hit) return { kind: "file", to: hit };
        }
      }
      const dir = folders.find((base) => base && this.dirs.has(base));
      return dir ? { kind: "folder", to: dir } : null;
    };

    if (clean.startsWith(".")) {
      const base = joinPath(dirOf(from), clean);
      if (base) return local([base]);
      // "." or ".." can be the top folder itself. One more ".." is outside the repo, where we can't follow.
      return joinPath(dirOf(from), `${clean}/x`) === "x" ? local(["index"]) : null;
    }
    // Deno imports by web address ("https://deno.land/std/path/mod.ts") or registry ("npm:chalk@5", "jsr:@std/path").
    const site = /^https?:\/\/([^/?#]+)/i.exec(clean);
    if (site) return { kind: "external", name: site[1] };
    const registry = /^(?:npm|jsr):(.+)$/.exec(clean);
    if (registry) return { kind: "external", name: packageName(registry[1]).replace(/(?<=.)@.*$/, "") };
    // With baseUrl "src", "react" could be a folder src/react. TypeScript only takes a file from there, so when
    // there's only a folder and react is a package the project depends on, or one of Node's own, it's the package.
    // A shortcut written out in paths ("shared/*") says where that name lives, so its folder still counts.
    const shortcuts = this.tsAliases(clean, from);
    const known = this.config.jsDependencies.has(packageName(clean)) || NODE_BUILTINS.has(packageName(clean));
    const aliased = local(shortcuts.all, known ? shortcuts.written : shortcuts.all);
    const onlyTypes = aliased?.kind === "file" && TYPES_ONLY.test(aliased.to); // then the package itself may have the code
    if (aliased && !onlyTypes) return aliased;
    if (clean.startsWith("#")) return local([...this.privateImports(clean, from), ...this.inProject(from, clean.startsWith("#shared/") ? [clean.slice(1)] : [])]);
    // "$app" and "$env" are SvelteKit's own, and "$lib" is a folder that every project made with it has.
    if (/^\$(app|env|service-worker)(\/|$)/.test(clean)) return aliased ?? { kind: "external", name: "@sveltejs/kit" };
    if (/^\$lib(\/|$)/.test(clean)) return local(this.inProject(from, [`src/${clean.slice(1)}`])) ?? aliased;
    // No settings file explains the shortcut, so try the folders it usually means. Two signs is the top folder in Nuxt.
    if (/^(~~|@@)\//.test(clean)) return local(this.inProject(from, [clean.slice(3)]));
    if (/^[~@]\//.test(clean)) return local(this.inProject(from, [`src/${clean.slice(2)}`, clean.slice(2), `app/${clean.slice(2)}`]));
    if (clean.startsWith("/")) return local([clean.slice(1), `public${clean}`]);

    const name = packageName(clean);
    const pkg = this.config.packages.get(name);
    if (pkg) {
      const hit = local(packageFiles(pkg, clean.slice(name.length + 1)));
      if (hit) return hit;
      if (aliased) return aliased;
      if (pkg.dir && this.dirs.has(pkg.dir)) return { kind: "folder", to: pkg.dir };
    }
    return aliased ?? { kind: "external", name };
  }

  /**
   * Places a tsconfig shortcut could point to, from the nearest tsconfig above the file. `written` leaves out the
   * ones every name falls into, baseUrl and a paths entry of only "*", and keeps shortcuts for a name of their own.
   */
  private tsAliases(spec: string, from: string): { all: string[]; written: string[] } {
    const all: string[] = [];
    const written: string[] = [];
    for (const config of this.config.tsConfigs) {
      if (config.dir && !from.startsWith(`${config.dir}/`)) continue;
      // The most specific shortcut wins, so try the longest ones first.
      for (const pattern of Object.keys(config.paths).sort((a, b) => b.length - a.length)) {
        const rest = matchWildcard(pattern, spec);
        if (rest === undefined) continue;
        const targets = config.paths[pattern].map((target) => target.replace("*", rest));
        all.push(...targets);
        if (pattern !== "*") written.push(...targets);
      }
      if (config.baseUrl !== undefined) all.push(joinPath(config.baseUrl, spec));
    }
    return { all, written };
  }

  /** These places in the project a file belongs to: the nearest folder above it with a package.json, and then the top folder. */
  private inProject(from: string, places: string[]): string[] {
    const found: string[] = [];
    for (let dir = dirOf(from); dir; dir = dirOf(dir)) if (this.files.has(`${dir}/package.json`)) found.push(...places.map((place) => `${dir}/${place}`));
    return [...found, ...places];
  }

  private privateImports(spec: string, from: string): string[] {
    for (const pkg of this.config.packages.values()) {
      if (pkg.dir && !from.startsWith(`${pkg.dir}/`)) continue;
      for (const [pattern, targets] of Object.entries(pkg.imports)) {
        const rest = matchWildcard(pattern, spec);
        if (rest !== undefined) return targets.flatMap((t) => withoutBuildFolder(t.replace("*", rest))).map((t) => joinPath(pkg.dir, t));
      }
    }
    return [];
  }

  private python(spec: string, from: string): Resolution {
    const dots = /^\.*/.exec(spec)![0].length;
    const parts = spec.slice(dots).split(".").filter(Boolean);
    if (dots > 0) {
      let dir = dirOf(from);
      for (let i = 1; i < dots; i++) dir = dirOf(dir);
      // "from .app import Flask" arrives as ".app.Flask" too. Flask may be a file or just a name in
      // app.py, so try the full path first and then without the last part.
      for (let n = parts.length; n >= Math.max(0, parts.length - 1); n--) {
        const base = joinPath(dir, parts.slice(0, n).join("/"));
        const hit = this.firstFile([`${base}.py`, base ? `${base}/__init__.py` : "__init__.py", `${base}.pyi`]);
        if (hit) return { kind: "file", to: hit };
        if (n === parts.length && base && this.dirs.has(base)) return { kind: "folder", to: base };
      }
      return null;
    }
    for (let n = parts.length; n >= 1; n--) {
      const path = parts.slice(0, n).join("/");
      const files = [`${path}.py`, `${path}/__init__.py`, `${path}.pyi`];
      const hits = files.flatMap((file) => (this.suffix.get(file) ?? []).map((hit) => ({ hit, root: hit.slice(0, -file.length - 1), file })));
      const best = this.bestPythonRoot(hits, from);
      if (best) return { kind: "file", to: best.hit };
      if (n > 1) {
        const dirs = (this.dirSuffix.get(path) ?? []).map((hit) => ({ hit, root: hit.slice(0, -path.length - 1), file: path }));
        const dir = this.bestPythonRoot(dirs, from);
        if (dir) return { kind: "folder", to: dir.hit };
      }
    }
    return { kind: "external", name: parts[0] };
  }

  /**
   * Python looks for "import flask" in a few starting folders, never in a random subfolder that
   * happens to contain a flask.py. This keeps only matches Python itself could find.
   */
  private bestPythonRoot<T extends { hit: string; root: string; file: string }>(matches: T[], from: string): T | undefined {
    const above = (root: string) => root === "" || from.startsWith(`${root}/`);
    const isSide = (path: string) => /^(tests?|testing|examples?|docs?|samples?|benchmarks?)$/i.test(path.split("/")[0]);
    const possible = matches.filter(({ root, file }) => {
      if (this.files.has(root ? `${root}/__init__.py` : "__init__.py")) return false; // inside a package, so not a starting folder
      if (above(root)) return true;
      // Code doesn't import from another part's tests or examples.
      if (isSide(root) && root.split("/")[0] !== from.split("/")[0]) return false;
      const isProject = /(^|\/)(src|lib|python)$/.test(root) || ["pyproject.toml", "setup.py", "setup.cfg"].some((f) => this.files.has(`${root}/${f}`));
      return isProject || file.includes("/"); // a lone utils.py elsewhere is probably not the one
    });
    // Nearest folder above the file first, then the shortest path.
    const rank = ({ root }: T) => (above(root) && root ? -root.length : root === "" ? 0 : 1 + root.split("/").length);
    return possible.sort((a, b) => rank(a) - rank(b))[0];
  }

  private go(spec: string, from: string): Resolution {
    const parts = spec.split("/");
    // go.mod says which import paths belong to this repo. The longest match wins in multi-module repos.
    const goModule = [...this.config.goModules.keys()].filter((m) => spec === m || spec.startsWith(`${m}/`)).sort((a, b) => b.length - a.length)[0];
    if (goModule !== undefined) {
      const dir = joinPath(this.config.goModules.get(goModule)!, spec.slice(goModule.length));
      return dir === "" || this.dirs.has(dir) ? { kind: "folder", to: dir } : null;
    }
    const { goName } = this.config, isOld = !this.config.goModules.size && !WITH_GO.test(parts[0]);
    if (isOld) {
      // Old projects without go.mod. The whole workspace of Go can be in the repo, with "src/shop/store" for "shop/store".
      const own = goName && spec.startsWith(`${goName}/`) ? spec.slice(goName.length + 1) : undefined;
      const dir = [`src/${spec}`, own].find((folder) => folder && this.dirs.has(folder));
      if (dir) return { kind: "folder", to: dir };
      if (spec === goName) return { kind: "folder", to: "" };
    }
    if (parts.length === 1 || !parts[0].includes(".")) return { kind: "external", name: spec }; // standard library
    if (isOld) {
      // Or else the longest tail of the path that matches a folder.
      for (let i = 1; i <= parts.length - 2; i++) {
        const dir = this.dirBySuffix(parts.slice(i).join("/"), from);
        if (dir) return { kind: "folder", to: dir };
      }
    }
    return { kind: "external", name: parts.slice(0, 3).join("/") };
  }

  private jvm(spec: string, from: string): Resolution {
    const clean = spec.replace(/^static\s+/, "").replace(/\.\*$/, "");
    if (/^(java|javax|kotlin|scala|android|androidx)\./.test(clean)) {
      return { kind: "external", name: clean.split(".").slice(0, 2).join(".") };
    }
    const parts = clean.split(".");
    // Class first, then drop the last part for static members and inner classes.
    for (let n = parts.length; n >= Math.max(1, parts.length - 2); n--) {
      const p = parts.slice(0, n).join("/");
      const hits = [`${p}.java`, `${p}.kt`, `${p}.scala`].flatMap((file) => this.suffix.get(file) ?? []);
      if (hits.length) return { kind: "file", to: bestPlatform(hits, from)[0] };
    }
    const dirs = (path: string) => bestPlatform(this.dirSuffix.get(path) ?? [], from, "/x");
    // A package with a short name like "okio" counts only at the top of a source folder. Elsewhere it's any folder with that name.
    const atTop = (folder: string) => sourceSetOf(`${folder}/x`)?.inside === parts[0];
    const [dir, ...also] = parts.length > 1 ? dirs(parts.join("/")) : dirs(parts[0]).filter(atTop);
    if (dir) return { kind: "folder", to: dir, also };
    // Kotlin and Scala files can hold several classes, so the class name may not match a file name.
    const [parent, ...others] = parts.length > 2 ? dirs(parts.slice(0, -1).join("/")) : [];
    if (parent) return { kind: "folder", to: parent, name: parts[parts.length - 1], also: others };
    return { kind: "external", name: parts.slice(0, 2).join(".") };
  }

  private rust(spec: string, from: string): Resolution {
    // The folder where this file's child modules live: "a/b.rs" → "a/b", "a/b/mod.rs" → "a/b".
    const fileName = nameOf(from);
    const isModRoot = ["mod.rs", "lib.rs", "main.rs"].includes(fileName);
    const moduleDir = isModRoot ? dirOf(from) : stripDotSlash(`${dirOf(from)}/${fileName.replace(/\.rs$/, "")}`);

    if (spec.startsWith("mod:")) {
      const name = spec.slice(4);
      const hit = this.firstFile([`${moduleDir}/${name}.rs`, `${moduleDir}/${name}/mod.rs`].map(stripDotSlash));
      return hit ? { kind: "file", to: hit } : null;
    }

    const segs = spec.split("::").filter(Boolean);
    if (!segs.length) return null;
    let base: string;
    let rest: string[];
    if (segs[0] === "crate") {
      base = crateRoot(from);
      rest = segs.slice(1);
    } else if (segs[0] === "self") {
      base = moduleDir;
      rest = segs.slice(1);
    } else if (segs[0] === "super") {
      let i = 0;
      base = moduleDir;
      while (segs[i] === "super") {
        base = dirOf(base);
        i++;
      }
      rest = segs.slice(i);
    } else {
      // A module next to the crate root (older Rust code), or else an outside crate like serde.
      base = crateRoot(from);
      rest = segs;
      const local = this.firstFile([`${base}/${segs[0]}.rs`, `${base}/${segs[0]}/mod.rs`].map(stripDotSlash));
      if (!local) {
        const crate = this.config.crates.get(segs[0]);
        if (crate === undefined) return { kind: "external", name: segs[0] };
        base = joinPath(crate, "src"); // another crate in this repo, or this one used by its own tests
        rest = segs.slice(1);
      }
    }
    for (let k = rest.length; k >= 1; k--) {
      const p = stripDotSlash(`${base}/${rest.slice(0, k).join("/")}`);
      const hit = this.firstFile([`${p}.rs`, `${p}/mod.rs`]);
      if (hit) return { kind: "file", to: hit };
    }
    // "crate::Config" can be declared in the module's own file instead of in a file of its own.
    const own = this.firstFile([`${base}.rs`, `${base}/mod.rs`, `${base}/lib.rs`, `${base}/main.rs`].map(stripDotSlash));
    return own ? { kind: "file", to: own } : null;
  }

  private ruby(spec: string, from: string): Resolution {
    if (spec.startsWith(".")) {
      const base = joinPath(dirOf(from), spec);
      const hit = this.firstFile([base, `${base}.rb`]);
      return hit ? { kind: "file", to: hit } : null;
    }
    // Ruby looks in a few starting folders. Without this, "require 'json'" (built into Ruby) would
    // lead to any json.rb in the repo.
    const file = `${spec}.rb`;
    const isStart = (root: string) => root === "" || /(^|\/)(lib|test|spec|app|src)$/.test(root);
    const hits = (this.suffix.get(file) ?? []).filter((hit) => isStart(hit.slice(0, -file.length - 1)));
    if (hits.length) return { kind: "file", to: closest(hits, from) };
    return { kind: "external", name: spec.split("/")[0] };
  }

  private cFamily(spec: string, from: string): Resolution {
    const system = spec.startsWith("<");
    // Code written on Windows can say "sub\util.h". Compilers there take it, so it means sub/util.h.
    const name = spec.replace(/^[<"]|[>"]$/g, "").replace(/\\/g, "/");
    if (!system) {
      const local = joinPath(dirOf(from), name);
      if (this.files.has(local)) return { kind: "file", to: local };
    }
    const hit = this.bySuffix([name], from);
    // <string.h> is the compiler's own, unless the repo keeps it in a folder meant for headers.
    const isOurs = hit && (!system || name.includes("/") || /^(.*\/)?(include|inc|src|lib)\/[^/]+$|^[^/]+$/.test(hit));
    if (isOurs) return { kind: "file", to: hit };
    return system ? { kind: "external", name } : null;
  }

  /** Visual Basic finds the project's own files by name, so only the packages of others count. "Imports Shop.My.Resources" is the project's own. */
  private visualBasic(spec: string): Resolution {
    this.ownBasic ??= new Set(this.sources.flatMap(({ path, content }) => (/\.vbproj$/i.test(path) ? [path.split("/").at(-1)!.replace(/\.\w+$/, "").replace(/\W/g, "_"), /<RootNamespace>([^<.]{1,200})/.exec(content)?.[1] ?? ""] : /\.vb$/i.test(path) ? Array.from(content.matchAll(/^[ \t]*Namespace[ \t]{1,9}(\w{1,200})/gim), ([, name]) => name) : []).map((name) => name.toLowerCase())));
    const name = spec.split(".")[0];
    return this.ownBasic.has(name.toLowerCase()) ? null : { kind: "external", name };
  }

  /** C# doesn't care about folders: `using Shop.Data` means every file that says `namespace Shop.Data`. */
  private cSharp(spec: string): Resolution {
    const known = (this.namespaces ??= findNamespaces(this.sources));
    const parent = spec.split(".").slice(0, -1).join(".");
    // `using static Shop.Prices` names a class, so the namespace is the part before it.
    const folder = known.get(spec) ?? known.get(parent);
    if (folder !== undefined) return { kind: "folder", to: folder };
    // Worked out once: asking every namespace for every using froze the server on a crafted repo.
    this.namespaceStarts ??= new Set([...known.keys()].flatMap((name) => name.split(".").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("."))));
    return this.namespaceStarts.has(spec) ? null : { kind: "external", name: spec.split(".")[0] };
  }

  private php(spec: string, from: string): Resolution {
    if (/^\w+$/.test(spec)) return { kind: "external", name: "PHP" }; // "use Closure" is built into PHP
    if (spec.includes("\\")) {
      const p = spec.replace(/^\\/, "").replace(/\\/g, "/");
      // composer.json says which folder each namespace lives in.
      for (const [prefix, folders] of this.config.phpNamespaces) {
        if (!p.startsWith(prefix)) continue;
        const own = this.firstFile(folders.map((folder) => `${joinPath(folder, p.slice(prefix.length))}.php`));
        if (own) return { kind: "file", to: own };
      }
      const hit = this.bySuffix([`${p}.php`], from) ?? this.byLowerSuffix(`${p}.php`, from);
      if (hit) return { kind: "file", to: hit };
      return { kind: "external", name: p.split("/")[0] };
    }
    const hit = this.firstFile([joinPath(dirOf(from), spec)]) ?? this.bySuffix([spec.replace(/^\.?\//, "")], from) ?? this.byLowerSuffix(spec.replace(/^(\.{0,2}\/)+/, ""), from); // on Windows "includes/" also finds "Includes/"
    return hit ? { kind: "file", to: hit } : null;
  }

  private dart(spec: string, from: string): Resolution {
    if (spec.startsWith("dart:")) return { kind: "external", name: spec };
    if (spec.startsWith("package:")) {
      const [pkg, ...rest] = spec.slice(8).split("/");
      const dirs = this.config.dartPackages.get(pkg);
      if (!dirs) return { kind: "external", name: pkg };
      // Code that a tool writes while building, like "user.g.dart", often isn't in the repo.
      const own = joinPath(closest(dirs, from), `lib/${rest.join("/")}`);
      return this.files.has(own) ? { kind: "file", to: own } : null;
    }
    const base = joinPath(dirOf(from), spec);
    return this.files.has(base) ? { kind: "file", to: base } : null;
  }

  /** "import Networking" means a whole module. Package.swift says which folder that is. */
  private swift(spec: string): Resolution {
    const name = spec.split(".")[0];
    const dir = this.config.swiftModules.get(name);
    return dir && this.dirs.has(dir) ? { kind: "folder", to: dir } : { kind: "external", name };
  }

  private style(spec: string, from: string): Resolution {
    if (/^(https?:)?\//.test(spec)) return this.url(spec, from);
    if (spec.startsWith("~") || spec.startsWith("sass:")) return { kind: "external", name: spec.replace(/^~/, "").split("/")[0] };
    // Bare names like "variables" are usually local partials (_variables.scss), so look locally first.
    const base = joinPath(dirOf(from), spec);
    if (base) {
      const dir = dirOf(base);
      const name = nameOf(base);
      const prefix = dir ? `${dir}/` : "";
      // Sass tries its own files and partials (also the older .sass ones) before a plain .css, then a folder's index file.
      const sass = [
        `${base}.scss`, `${base}.sass`, `${prefix}_${name}.scss`, `${prefix}_${name}.sass`, `${prefix}_${name}`, `${base}.css`,
        `${base}/_index.scss`, `${base}/index.scss`, `${base}/_index.sass`, `${base}/index.sass`,
      ];
      const less = [`${base}.less`, `${base}.css`];
      // Less looks for its own files first. Plain CSS can't load Sass at all, so it takes the .css file.
      const order = from.endsWith(".less") ? [...less, ...sass] : from.endsWith(".css") ? [`${base}.css`, ...sass, ...less] : [...sass, ...less];
      const hit = this.firstFile([base, ...order]);
      if (hit) return { kind: "file", to: hit };
    }
    return spec.startsWith(".") ? null : { kind: "external", name: spec.split("/")[0] };
  }

  /**
   * An address from HTML, CSS or a quoted file name. With `guess` we don't know which folder it
   * starts from, so the folders above are tried too, but only an exact file counts.
   */
  url(address: string, from: string, guess = false, withSite = true): Resolution {
    const site = /^(?:https?:)?\/\/([^/?#]+)/i.exec(address);
    if (site) return { kind: "external", name: site[1] };
    // "mailto:", "javascript:" and template placeholders like {{ url }} don't point to a file.
    // What comes after the "?" is for that page: "cart.jsp?id=<%= id %>" is always the page "cart.jsp".
    if (/^[a-z][\w+.-]*:/i.test(address) || /[{}<>]/.test(address.split("?")[0])) return null;

    let path = address.split(/[?#]/)[0].replace(/\\/g, "/");
    try {
      path = decodeURIComponent(path); // "my%20photo.png" is the file "my photo.png"
    } catch {
      // A stray % sign: use the address as it is.
    }
    if (!path) return null;

    const fromTop = /^~?@?\//.test(path); // "/logo.png", or "@/logo.png" in Vue
    const rest = path.replace(/^~?@?\//, "");
    const folders = [dirOf(from)];
    while (folders[folders.length - 1]) folders.push(dirOf(folders[folders.length - 1]));

    let bases: string[] = [];
    if (!fromTop) bases.push(joinPath(dirOf(from), path));
    // "/logo.png" starts at the website's top folder, which can be any folder above this file.
    // Look from the top down for those, and from the nearest folder up for guesses.
    if (fromTop) folders.reverse();
    if (fromTop || guess) bases.push(...folders.flatMap((dir) => SITE_FOLDERS.map((site) => joinPath(dir, site + rest))));
    // joinPath gives "" for the top folder, but also when a path with a name in it climbs out of the repo.
    if (/[^./]/.test(path)) bases = bases.filter(Boolean);

    for (const base of bases) {
      const hit = this.firstFile([base]) ?? (guess ? undefined : this.firstFile(pageCandidates(base)));
      if (hit) return { kind: "file", to: hit };
    }
    // The site is made with the style sheet "style.css", and people write that one as "style.scss".
    if (guess && path.endsWith(".css")) {
      const hit = this.firstFile(bases.flatMap((base) => [".scss", ".sass", ".less"].map((end) => base.replace(/\.css$/, end))));
      if (hit) return { kind: "file", to: hit };
    }
    // "Images/Logo.PNG" works on Windows even when the file is images/logo.png, so people write it.
    for (const base of bases) {
      const hit = this.lowerSuffix.get(base.toLowerCase())?.find((p) => p.length === base.length);
      if (hit) return { kind: "file", to: hit };
    }
    // No file has this address, but a class of a website made with Java can answer it.
    const servlet = this.servlet(path, from);
    if (servlet) return { kind: "file", to: servlet };
    // "/shop/css/cart.css" is "css/cart.css" for a site that's called "shop".
    const [first, ...inside] = rest.split("/");
    const isSite = withSite && fromTop && inside.length > 0 && (isForJava(from) || folders.some((dir) => nameOf(dir).toLowerCase() === first.toLowerCase()));
    return isSite ? this.url(`/${inside.join("/")}`, from, guess, false) : null;
  }

  private servlet(address: string, from: string): string | undefined {
    this.answering ??= servletsIn(this.sources, (name, web) => this.bySuffix([`${name.replaceAll(".", "/")}.java`, `${name.replaceAll(".", "/")}.kt`], web));
    const found = this.answering.size ? answers(this.answering, address) : undefined;
    return found && closest(found, from);
  }

  /** The classes of a website made with Java that a page's script asks for something. */
  servletsAsked({ path, content }: SourceFile): string[] {
    this.servlet("", path); // finds them all the first time
    return this.answering!.size ? askedFor(content).map((address) => this.servlet(address, path)).filter((file) => file !== undefined) : [];
  }

  /** A page by its name, in one of these folders: "users/login" is "views/users/login.ejs", and "posts.index" is "posts/index.blade.php". */
  view(name: string, from: string, within: readonly string[]): Resolution {
    const plain = name.replace(/^[/@]+/, "");
    if (within === SPRING_PAGES) {
      const hit = this.bySuffix(within.flatMap((folder) => ["", ...SPRING_ENDINGS].map((end) => folder + plain + end)), from);
      return hit && /\.(html|jspx?|ftlh?|mustache|hbs)$/.test(hit) ? { kind: "file", to: hit } : null;
    }
    // Laravel writes a dot for each folder. In any other name it's the dot of an ending.
    const names = /\.php$/.test(from) && !/[/:]|\.(php|html|twig)$/.test(plain) && plain.includes(".") ? [plain.replaceAll(".", "/"), plain] : [plain];
    const files = names.flatMap((n) => [...VIEW_ENDINGS.map((end) => n + end), ...VIEW_ENDINGS.slice(1).map((end) => `${n}/index${end}`)]);
    const folders = [dirOf(from)];
    while (folders[folders.length - 1]) folders.push(dirOf(folders[folders.length - 1]));
    // Inside a page, a name can also start from the page's own folder. Handlebars keeps the parts of pages in "partials".
    const isPage = within.includes("views/") && /(^|\/)(views|templates|layout|_includes)\//i.test(from);
    const places = name.startsWith(".") ? [dirOf(from)] : folders.flatMap((dir) => [...(isPage ? ["", "partials/"] : []), ...within].map((folder) => joinPath(dir, `${folder}x`).slice(0, -1)));
    for (const place of places) {
      const hit = this.firstFile(files.map((file) => joinPath(place.replace(/\/$/, ""), file)));
      if (hit && hit !== from && IS_VIEW.test(hit)) return { kind: "file", to: hit };
    }
    return null;
  }

  private generic(spec: string, from: string): Resolution {
    if (spec.startsWith(".")) {
      const hit = this.firstFile([joinPath(dirOf(from), spec)]);
      return hit ? { kind: "file", to: hit } : null;
    }
    const hit = this.bySuffix([spec], from);
    return hit ? { kind: "file", to: hit } : { kind: "external", name: spec.split(/[/.:]/)[0] };
  }

  // ---------- helpers ----------

  private firstFile(candidates: string[]): string | undefined {
    return candidates.find((c) => c && this.files.has(c));
  }

  private bySuffix(candidates: string[], from: string): string | undefined {
    for (const c of candidates) {
      if (!c) continue;
      if (this.files.has(c)) return c;
      const hits = this.suffix.get(c);
      if (hits?.length) return closest(hits, from);
    }
    return undefined;
  }

  private byLowerSuffix(candidate: string, from: string): string | undefined {
    const hits = this.lowerSuffix.get(candidate.toLowerCase());
    return hits?.length ? closest(hits, from) : undefined;
  }

  private dirBySuffix(tail: string, from: string): string | undefined {
    if (this.dirs.has(tail)) return tail;
    const hits = this.dirSuffix.get(tail);
    return hits?.length ? closest(hits, from) : undefined;
  }
}

function push(map: Map<string, string[]>, key: string, value: string) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** "@/*" matches "@/lib/x" and gives "lib/x". Returns undefined when the pattern doesn't fit. */
function matchWildcard(pattern: string, text: string): string | undefined {
  const star = pattern.indexOf("*");
  if (star === -1) return pattern === text ? "" : undefined;
  const start = pattern.slice(0, star);
  const end = pattern.slice(star + 1);
  if (text.length < start.length + end.length || !text.startsWith(start) || !text.endsWith(end)) return undefined;
  return text.slice(start.length, text.length - end.length);
}

/**
 * package.json usually points at built files ("dist/index.js") that aren't in the repo.
 * The source sits in a folder with another name, so offer the likely ones.
 */
function withoutBuildFolder(path: string): string[] {
  const clean = path.replace(/^\.\//, "").replace(/\.d\.(m|c)?ts$/, "");
  const inBuild = /^(?:dist|build|lib|out|output|distribution|esm|cjs|es)\/(?:(?:esm|cjs|es|types|src)\/)?(.+)$/.exec(clean);
  if (!inBuild) return [clean];
  return [clean, ...["src", "source", "lib"].map((folder) => `${folder}/${inBuild[1]}`), inBuild[1]];
}

/** Files that importing a package of this repo, or a path inside it, could mean. */
function packageFiles(pkg: JsPackage, inside: string): string[] {
  const key = inside ? `./${inside}` : ".";
  const listed = Object.entries(pkg.exports).flatMap(([pattern, targets]) => {
    const rest = matchWildcard(pattern, key);
    return rest === undefined ? [] : targets.map((t) => t.replace("*", rest));
  });
  if (!inside) listed.push(...pkg.entries);
  const usual = inside ? [inside, `src/${inside}`, `source/${inside}`, `lib/${inside}`] : ["src/index", "source/index", "index", "lib/index", "src/main"];
  return [...listed.flatMap(withoutBuildFolder), ...usual].map((path) => joinPath(pkg.dir, path));
}

function jsCandidates(base: string): string[] {
  const out = [base, ...JS_EXTS.map((e) => base + e), ...JS_EXTS.map((e) => `${base}/index${e}`)];
  // TypeScript projects often write "./utils.js" for a file that is really utils.ts.
  const jsExt = /\.(m|c)?jsx?$/.exec(base);
  if (jsExt) {
    const stem = base.slice(0, -jsExt[0].length);
    out.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`);
  }
  return out;
}

/** The files a web server tries for "/about" or for a folder like "/". */
function pageCandidates(base: string): string[] {
  const inside = base && `${base}/`;
  return [`${base}.html`, `${base}.php`, `${inside}index.html`, `${inside}index.htm`, `${inside}index.php`].filter((p) => !p.startsWith("."));
}

/** "react-dom/client" → "react-dom", "@scope/pkg/sub" → "@scope/pkg". */
function packageName(spec: string): string {
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** Sorts copies of a Java or Kotlin file so the one this file's platform uses comes first. `tail` turns a folder into a path in it. */
function bestPlatform(paths: string[], from: string, tail = ""): string[] {
  if (paths.length < 2) return paths;
  const own = sourceSetOf(from);
  const fits = new Map(paths.map((p) => [p, platformFit(own, sourceSetOf(p + tail))]));
  const lowest = Math.min(...fits.values());
  const first = closest(paths.filter((p) => fits.get(p) === lowest), from);
  return [first, ...paths.filter((p) => p !== first).sort((a, b) => fits.get(a)! - fits.get(b)! || a.length - b.length)];
}

/** The folder Rust's `crate::` points to: the nearest "src" above the file, or the file's folder. */
function crateRoot(from: string): string {
  const parts = from.split("/");
  const src = parts.lastIndexOf("src");
  return src >= 0 ? parts.slice(0, src + 1).join("/") : dirOf(from);
}

function stripDotSlash(p: string): string {
  return p.replace(/^\.\//, "").replace(/^\/+/, "");
}

/**
 * C# namespace → the folder where most of its files are.
 * Many projects add a helper or two to .NET's own namespaces, such as `System`. That doesn't make `System`
 * theirs: `using System` still means .NET. Unless a good part of the project is in there, like .NET itself.
 */
function findNamespaces(sources: SourceFile[]): Map<string, string> {
  const folders = new Map<string, Map<string, number>>();
  const roots = new Map<string, number>();
  let all = 0;
  for (const { path, content } of sources) {
    if (!path.endsWith(".cs")) continue;
    for (const [, name] of content.matchAll(/^[ \t]*namespace[ \t]+([\w.]+)/gm)) {
      const root = name.split(".")[0];
      roots.set(root, (roots.get(root) ?? 0) + 1);
      all++;
      const counts = folders.get(name) ?? new Map<string, number>();
      folders.set(name, counts.set(dirOf(path), (counts.get(dirOf(path)) ?? 0) + 1));
    }
  }
  for (const root of ["System", "Microsoft"]) {
    if ((roots.get(root) ?? 0) < all / 4) for (const name of folders.keys()) if (name.split(".")[0] === root) folders.delete(name);
  }
  return new Map([...folders].map(([name, counts]) => [name, [...counts].sort((a, b) => b[1] - a[1])[0][0]]));
}
