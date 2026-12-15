// Turns an import string like "../utils" or "app.models" into a file in the repo,
// a folder in the repo, or the name of an outside package.
import { dirOf, joinPath, nameOf } from "./paths.ts";

export type Resolution =
  | { kind: "file"; to: string }
  | { kind: "folder"; to: string }
  | { kind: "external"; name: string }
  | null; // looked local but isn't in the repo

/** Folders that often hold a website's files without being part of the address. */
const SITE_FOLDERS = ["", "public/", "static/", "assets/", "src/", "templates/", "views/"];

const JS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".vue", ".svelte", ".astro", ".json"];

export class Resolver {
  private files: Set<string>;
  private dirs = new Set<string>();
  private suffix = new Map<string, string[]>();
  private lowerSuffix = new Map<string, string[]>();
  private dirSuffix = new Map<string, string[]>();

  constructor(paths: string[]) {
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
        return this.dotted(spec, from, ".");
      case "php":
        return this.php(spec, from);
      case "dart":
        return this.dart(spec, from);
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
    const clean = spec.split(/[?#]/)[0];
    let bases: string[];
    if (clean.startsWith(".")) bases = [joinPath(dirOf(from), clean)];
    else if (clean.startsWith("@/") || clean.startsWith("~/")) {
      const rest = clean.slice(2);
      bases = [`src/${rest}`, rest, `app/${rest}`];
    } else if (clean.startsWith("/")) bases = [clean.slice(1)];
    else return { kind: "external", name: packageName(clean) };

    for (const base of bases) {
      if (!base) continue;
      const hit = this.firstFile(jsCandidates(base));
      if (hit) return { kind: "file", to: hit };
      if (this.dirs.has(base)) return { kind: "folder", to: base };
    }
    return null;
  }

  private python(spec: string, from: string): Resolution {
    const dots = /^\.*/.exec(spec)![0].length;
    const rest = spec.slice(dots).replace(/\./g, "/");
    if (dots > 0) {
      let dir = dirOf(from);
      for (let i = 1; i < dots; i++) dir = dirOf(dir);
      const base = rest ? joinPath(dir, rest) : dir;
      const hit = this.firstFile([`${base}.py`, `${base}/__init__.py`, `${base}.pyi`]);
      if (hit) return { kind: "file", to: hit };
      if (base && this.dirs.has(base)) return { kind: "folder", to: base };
      return null;
    }
    const hit = this.bySuffix([`${rest}.py`, `${rest}/__init__.py`, `${rest}.pyi`], from);
    if (hit) return { kind: "file", to: hit };
    const dir = this.dirBySuffix(rest, from);
    if (dir && rest.includes("/")) return { kind: "folder", to: dir };
    return { kind: "external", name: spec.split(".")[0] };
  }

  private go(spec: string, from: string): Resolution {
    const parts = spec.split("/");
    if (parts.length === 1 || !parts[0].includes(".")) return { kind: "external", name: spec }; // standard library
    // Try the longest tail of the import path that matches a folder in the repo, at least two parts long.
    for (let i = 1; i <= parts.length - 2; i++) {
      const dir = this.dirBySuffix(parts.slice(i).join("/"), from);
      if (dir) return { kind: "folder", to: dir };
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
      const hit = this.bySuffix([`${p}.java`, `${p}.kt`, `${p}.scala`], from);
      if (hit) return { kind: "file", to: hit };
    }
    const dir = this.dirBySuffix(parts.join("/"), from);
    if (dir) return { kind: "folder", to: dir };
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
      if (!local) return { kind: "external", name: segs[0] };
    }
    for (let k = rest.length; k >= 1; k--) {
      const p = stripDotSlash(`${base}/${rest.slice(0, k).join("/")}`);
      const hit = this.firstFile([`${p}.rs`, `${p}/mod.rs`]);
      if (hit) return { kind: "file", to: hit };
    }
    return null;
  }

  private ruby(spec: string, from: string): Resolution {
    if (spec.startsWith(".")) {
      const base = joinPath(dirOf(from), spec);
      const hit = this.firstFile([base, `${base}.rb`]);
      return hit ? { kind: "file", to: hit } : null;
    }
    const hit = this.bySuffix([`${spec}.rb`, spec], from);
    if (hit) return { kind: "file", to: hit };
    return { kind: "external", name: spec.split("/")[0] };
  }

  private cFamily(spec: string, from: string): Resolution {
    const system = spec.startsWith("<");
    const name = spec.replace(/^[<"]|[>"]$/g, "");
    if (!system) {
      const local = joinPath(dirOf(from), name);
      if (this.files.has(local)) return { kind: "file", to: local };
    }
    const hit = this.bySuffix([name], from);
    if (hit) return { kind: "file", to: hit };
    return system ? { kind: "external", name } : null;
  }

  private dotted(spec: string, from: string, sep: string): Resolution {
    const parts = spec.split(sep);
    for (let i = 0; i < parts.length - 1; i++) {
      const dir = this.dirBySuffix(parts.slice(i).join("/"), from);
      if (dir) return { kind: "folder", to: dir };
    }
    return { kind: "external", name: parts[0] };
  }

  private php(spec: string, from: string): Resolution {
    if (spec.includes("\\")) {
      const p = spec.replace(/^\\/, "").replace(/\\/g, "/");
      const hit = this.bySuffix([`${p}.php`], from) ?? this.byLowerSuffix(`${p}.php`, from);
      if (hit) return { kind: "file", to: hit };
      return { kind: "external", name: p.split("/")[0] };
    }
    const hit = this.firstFile([joinPath(dirOf(from), spec)]) ?? this.bySuffix([spec.replace(/^\.?\//, "")], from);
    return hit ? { kind: "file", to: hit } : null;
  }

  private dart(spec: string, from: string): Resolution {
    if (spec.startsWith("dart:")) return { kind: "external", name: spec };
    if (spec.startsWith("package:")) {
      const [pkg, ...rest] = spec.slice(8).split("/");
      const hit = this.bySuffix([`lib/${rest.join("/")}`], from);
      return hit ? { kind: "file", to: hit } : { kind: "external", name: pkg };
    }
    const base = joinPath(dirOf(from), spec);
    return this.files.has(base) ? { kind: "file", to: base } : null;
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
      const hit = this.firstFile([
        base, `${base}.scss`, `${base}.css`, `${base}.less`, `${prefix}_${name}.scss`, `${prefix}_${name}`, `${base}/_index.scss`,
      ]);
      if (hit) return { kind: "file", to: hit };
    }
    return spec.startsWith(".") ? null : { kind: "external", name: spec.split("/")[0] };
  }

  /**
   * An address from HTML, CSS or a quoted file name. With `guess` we don't know which folder it
   * starts from, so the folders above are tried too, but only an exact file counts.
   */
  url(address: string, from: string, guess = false): Resolution {
    const site = /^(?:https?:)?\/\/([^/?#]+)/i.exec(address);
    if (site) return { kind: "external", name: site[1] };
    // "mailto:", "javascript:" and template placeholders like {{ url }} don't point to a file.
    if (/^[a-z][\w+.-]*:/i.test(address) || /[{}<>]/.test(address)) return null;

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
    // "Images/Logo.PNG" works on Windows even when the file is images/logo.png, so people write it.
    for (const base of bases) {
      const hit = this.lowerSuffix.get(base.toLowerCase())?.find((p) => p.length === base.length);
      if (hit) return { kind: "file", to: hit };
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

/** Among several matches, prefer the one that shares the most folders with the importing file. */
function closest(paths: string[], from: string): string {
  if (paths.length === 1) return paths[0];
  const fromParts = from.split("/");
  let best = paths[0];
  let bestScore = -1;
  for (const p of paths) {
    const parts = p.split("/");
    let score = 0;
    while (score < parts.length && score < fromParts.length && parts[score] === fromParts[score]) score++;
    if (score > bestScore || (score === bestScore && p.length < best.length)) {
      best = p;
      bestScore = score;
    }
  }
  return best;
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
