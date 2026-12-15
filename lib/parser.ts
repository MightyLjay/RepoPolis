// Finds the imports in one file: tree-sitter first, regex when tree-sitter can't.
import { createRequire } from "node:module";
import path from "node:path";
import { LANGUAGES, cleanSpec } from "./languages.ts";
import type { ParsedBy } from "./types.ts";

// Small local shapes for the parts of web-tree-sitter we use, so the code compiles even
// before `npm install` and works with both the 0.22 and the newer 0.25 APIs.
interface TSNode {
  text: string;
  childForFieldName(name: string): TSNode | null;
}
interface TSMatch {
  captures: { name: string; node: TSNode }[];
}
interface TSQuery {
  matches(node: TSNode): TSMatch[];
}
interface TSTree {
  rootNode: TSNode;
  delete(): void;
}
interface TSParser {
  setLanguage(language: unknown): void;
  parse(source: string): TSTree;
}
interface LoadedLanguage {
  parser: TSParser;
  queries: { query: TSQuery; calls?: string[] }[];
}

const requireFromProject = createRequire(path.join(process.cwd(), "package.json"));

let initPromise: Promise<{ Parser: any; Language: any; Query?: any } | null> | null = null;
let initError: string | undefined;
const languageCache = new Map<string, Promise<LoadedLanguage | null>>();

/** Why tree-sitter isn't running, if it isn't. Shown in the map's stats. */
export function parserNote(): string | undefined {
  return initError;
}

function initTreeSitter() {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const mod: any = await import("web-tree-sitter");
        const Parser = mod.Parser ?? mod.default ?? mod;
        const Language = mod.Language ?? Parser.Language;
        const packageDir = path.dirname(requireFromProject.resolve("web-tree-sitter"));
        await Parser.init({ locateFile: (file: string) => path.join(packageDir, file) });
        return { Parser, Language, Query: mod.Query };
      } catch (err) {
        initError = `Tree-sitter couldn't start, so all imports are estimated with regex (${(err as Error).message}).`;
        return null;
      }
    })();
  }
  return initPromise;
}

function loadLanguage(language: string): Promise<LoadedLanguage | null> {
  const spec = LANGUAGES[language];
  if (!spec?.grammar || !spec.queries?.length) return Promise.resolve(null);
  let pending = languageCache.get(language);
  if (!pending) {
    pending = (async () => {
      const ts = await initTreeSitter();
      if (!ts) return null;
      try {
        const wasmDir = path.join(path.dirname(requireFromProject.resolve("tree-sitter-wasms/package.json")), "out");
        const lang = await ts.Language.load(path.join(wasmDir, `tree-sitter-${spec.grammar}.wasm`));
        const parser: TSParser = new ts.Parser();
        parser.setLanguage(lang);
        // Compile each pattern on its own: one pattern a grammar doesn't know shouldn't sink the rest.
        const queries: LoadedLanguage["queries"] = [];
        for (const p of spec.queries!) {
          try {
            const query: TSQuery = typeof lang.query === "function" ? lang.query(p.query) : new ts.Query(lang, p.query);
            queries.push({ query, calls: p.calls });
          } catch {
            // Unknown node type for this grammar version: skip this pattern.
          }
        }
        return queries.length ? { parser, queries } : null;
      } catch {
        return null; // grammar file missing or incompatible: this language uses regex
      }
    })();
    languageCache.set(language, pending);
  }
  return pending;
}

function withTreeSitter(language: string, loaded: LoadedLanguage, content: string): string[] {
  const tree = loaded.parser.parse(content);
  const specs: string[] = [];
  try {
    for (const { query, calls } of loaded.queries) {
      for (const match of query.matches(tree.rootNode)) {
        const get = (name: string) => match.captures.find((c) => c.name === name)?.node;
        const fn = get("fn")?.text;
        if (calls && (!fn || !calls.includes(fn))) continue;

        const mod = get("mod");
        if (mod) {
          // Rust: only `mod x;` (no body) points at another file.
          const name = mod.childForFieldName("name")?.text;
          if (name && !mod.childForFieldName("body")) specs.push(`mod:${name}`);
          continue;
        }

        const src = get("src")?.text;
        if (!src) continue;
        const cleaned = cleanSpec(language, src, fn);
        const name = get("name")?.text;
        if (name && language === "python") {
          // "from . import views" can mean a module: offer both, the resolver keeps what exists.
          specs.push(cleaned.endsWith(".") ? `${cleaned}${name}` : `${cleaned}.${name}`);
        }
        specs.push(cleaned);
      }
    }
  } finally {
    tree.delete();
  }
  return specs;
}

function withRegex(language: string, content: string): string[] {
  const spec = LANGUAGES[language];
  const specs: string[] = [];
  for (const re of spec?.regex ?? []) {
    for (const m of content.matchAll(new RegExp(re.source, re.flags))) {
      if (!m[1]) continue;
      const fn = language === "ruby" && m[0].startsWith("require_relative") ? "require_relative" : undefined;
      const isRustMod = language === "rust" && /\bmod[ \t]/.test(m[0]) && !/\buse[ \t]/.test(m[0]);
      specs.push(isRustMod ? `mod:${m[1]}` : cleanSpec(language, m[1], fn));
    }
  }
  if (language === "go") {
    for (const block of content.matchAll(/^[ \t]*import[ \t]*\(([\s\S]*?)\)/gm)) {
      for (const m of block[1].matchAll(/"([^"\n]+)"/g)) specs.push(m[1]);
    }
  }
  if (language === "python") {
    // "from . import views" style: add the module-or-name form too, as tree-sitter does.
    for (const m of content.matchAll(/^[ \t]*from[ \t]+(\.+[\w.]*|[\w.]+)[ \t]+import[ \t]+\(?([\w ,]+)/gm)) {
      for (const name of m[2].split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
        specs.push(m[1].endsWith(".") ? `${m[1]}${name}` : `${m[1]}.${name}`);
      }
    }
  }
  return specs;
}

export async function extractImports(language: string, content: string): Promise<{ specs: string[]; parsedBy: ParsedBy }> {
  const spec = LANGUAGES[language];
  if (!spec) return { specs: [], parsedBy: "none" };

  const loaded = await loadLanguage(language);
  if (loaded) {
    try {
      return { specs: unique(withTreeSitter(language, loaded, content)), parsedBy: "tree-sitter" };
    } catch {
      // A file tree-sitter can't handle: fall through to regex.
    }
  }
  if (spec.regex?.length) return { specs: unique(withRegex(language, content)), parsedBy: "regex" };
  return { specs: [], parsedBy: "none" };
}

function unique(list: string[]): string[] {
  return [...new Set(list.filter(Boolean))];
}
