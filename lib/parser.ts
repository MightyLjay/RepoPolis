// Finds what one file uses: tree-sitter first, regex when tree-sitter can't.
// This runs on the server and in the browser, so it never looks for files itself:
// each place passes in a WasmSource that says where tree-sitter's files are.
import { LANGUAGES, cleanSpec, expandUse } from "./languages.ts";
import { SYMBOL_QUERIES, arrangeSymbols, isWrappedFunction, listedExports, pagePartName, plainCName, plainCppName, sharesName, type FoundSymbol } from "./symbols.ts";
import { readGodotScript } from "./gdscript.ts";
import { importsInVisualBasic, readVisualBasic } from "./visual-basic.ts";
import { repairGrammar } from "./grammar-fixes.ts";
import type { CodeSymbol, ParsedBy } from "./types.ts";
import type { Language, Node, Parser, Query } from "web-tree-sitter";
import { attributeUrls, quotedUrls, tagUrls, unwrapCssUrl, viewNames, type UrlRef } from "./urls.ts";

/** Where to get tree-sitter: from disk on the server, by URL in the browser. */
export interface WasmSource {
  /** Starts a fresh copy of tree-sitter's engine. */
  start(): Promise<Engine>;
  /** Reads the grammar for one language, e.g. "python". */
  readGrammar(name: string): Promise<Uint8Array>;
}

/** Everything one file uses, as written in its code. */
export interface FileRefs {
  /** Imports, e.g. "./utils" or "react". */
  imports: string[];
  /** Addresses of pages, styles, scripts and media. */
  urls: UrlRef[];
  parsedBy: ParsedBy;
  /** Missing when we can't list them for this language. */
  symbols?: CodeSymbol[];
}

export interface CodeParser {
  /**
   * Starts loading the engine and what these languages need, all at the same time. `read` loads what's missing by
   * itself, but one language after the other, and over the internet each one takes a moment.
   */
  prepare(languages: Iterable<string>): void;
  /** `quick` searches the text instead of working out its structure. */
  read(language: string, content: string, quick?: boolean): Promise<FileRefs>;
  /** Plain-English warning when tree-sitter isn't working properly. Shown on the map. */
  note(): string | undefined;
}

export interface Engine {
  Parser: typeof Parser;
  Language: typeof Language;
  Query: typeof Query;
}
interface LoadedLanguage {
  parser: Parser;
  /** All patterns for this language in one. Asking them one by one made reading four times slower. */
  query: Query;
  /** What each pattern in `query` is for, in the same order. */
  patterns: Pattern[];
}
interface Pattern {
  text: string;
  /** Only count calls to these functions, such as "require". */
  calls?: string[];
  /** Set when the pattern finds functions and classes instead of imports. */
  symbol?: FoundSymbol["kind"];
}

/** Languages that mix HTML tags with other code, which tree-sitter's HTML rules can't read. */
const HAS_TAGS = new Set(["html", "php", "vue", "svelte", "astro"]);

/** Pages with styles and scripts inside, which are read with these languages' own rules. */
const INSIDE: Record<string, string[]> = { html: ["css", "javascript"], vue: ["css", "javascript"], svelte: ["css", "javascript"], astro: ["css", "javascript", "typescript"] };

/** One running engine with the grammars loaded into it. If it crashes, all of this is replaced. */
interface Running {
  engine: Promise<Engine | null>;
  languages: Map<string, Promise<LoadedLanguage | null>>;
  engineFailed: boolean;
  failedLanguages: Set<string>;
}

/** Longest time for one file. Nearly all take far less than a second, a 4,000-line Swift test file about 0.1. */
const MAX_FILE_MS = 5000;

export function createParser(wasm: WasmSource): CodeParser {
  // A server can hold several copies of this file, one per API route. They share one engine, because
  // every engine takes memory of its own.
  const shared = globalThis as { treeSitter?: Running };

  function startEngine(): Running {
    const running: Running = { engine: Promise.resolve(null), languages: new Map(), engineFailed: false, failedLanguages: new Set() };
    running.engine = wasm.start().catch((err) => {
      running.engineFailed = true;
      console.warn("Tree-sitter couldn't start:", err);
      return null;
    });
    return running;
  }
  const current = () => (shared.treeSitter ??= startEngine());

  function loadLanguage(language: string): Promise<LoadedLanguage | null> {
    const spec = LANGUAGES[language];
    if (!spec?.grammar || !spec.queries?.length) return Promise.resolve(null);
    const { engine, languages, failedLanguages } = current();
    let pending = languages.get(language);
    if (!pending) {
      pending = (async () => {
        const ts = await engine;
        if (!ts) return null;
        try {
          const bytes = await wasm.readGrammar(spec.grammar!);
          repairGrammar(spec.grammar!, bytes);
          const lang = await ts.Language.load(bytes);
          const parser = new ts.Parser();
          parser.setLanguage(lang);
          const wanted: Pattern[] = spec.queries!.map((p) => ({ text: p.query, calls: p.calls }));
          for (const [kind, texts] of Object.entries(SYMBOL_QUERIES[language] ?? {})) {
            wanted.push(...texts.map((text) => ({ text, symbol: kind as FoundSymbol["kind"] })));
          }
          // Try each pattern on its own first: one that a grammar doesn't know shouldn't sink the rest.
          const patterns = wanted.filter(({ text }) => {
            try {
              new ts.Query(lang, text).delete();
              return true;
            } catch (err) {
              failedLanguages.add(language);
              console.warn(`Tree-sitter pattern skipped for ${language}: ${text}`, err);
              return false;
            }
          });
          return patterns.length ? { parser, patterns, query: new ts.Query(lang, patterns.map((p) => p.text).join("\n")) } : null;
        } catch (err) {
          // Say so out loud. A silent fallback here once hid that tree-sitter never ran at all.
          failedLanguages.add(language);
          console.warn(`Tree-sitter couldn't load ${language}:`, err);
          return null;
        }
      })();
      languages.set(language, pending);
    }
    return pending;
  }

  async function readCode(language: string, content: string, quick = false): Promise<FileRefs> {
    // The scenes and scripts that it uses are found in games.ts.
    if (language === "gdscript") return { imports: [], urls: [], parsedBy: "lines", symbols: readGodotScript(content) };
    // So are the files that it uses, in visual-basic.ts.
    if (language === "visual_basic") return { imports: importsInVisualBasic(content), urls: [], parsedBy: "lines", symbols: readVisualBasic(content) };
    if (language === "javascript" && WITH_FLOW.test(content.slice(0, 3000))) return readCode("tsx", withNames(content), quick);
    const spec = LANGUAGES[language];
    if (!spec) return { imports: [], urls: [], parsedBy: "none" };

    const running = current();
    const loaded = quick || tooNested(content) ? null : await loadLanguage(language);
    if (loaded) {
      try {
        const { code, top } = prepare(language, content);
        const { imports, urls, inside, symbols } = withTreeSitter(language, loaded, code);
        if (top) inside.unshift(top);
        // PHP pages are part code, part HTML. The code is read above, the HTML by text search.
        if (language === "php") urls.push(...tagUrls(content));
        // Styles and scripts written inside an HTML page get read with their own language's rules.
        for (const block of inside) {
          const refs = await readCode(block.language, block.code);
          urls.push(...refs.urls);
          if (block.language === "css") urls.push(...refs.imports.map((url) => ({ url, link: false, estimated: refs.parsedBy === "regex" })));
          else imports.push(...refs.imports);
          symbols.push(...(refs.symbols ?? []).map((s) => ({ ...s, line: s.line + block.row })));
        }
        if (inside.length) symbols.sort((a, b) => a.line - b.line); // a page's script among its parts, in order
        const canList = language in SYMBOL_QUERIES || symbols.length > 0;
        return { imports: unique(imports), urls, parsedBy: "tree-sitter", ...(canList ? { symbols } : {}) };
      } catch (err) {
        // A file tree-sitter can't handle: fall through to regex. If the engine itself broke, every file after
        // this one would fail as well, for every visitor. So throw it away, and the next file starts a new one.
        if (!(err instanceof TooSlow)) {
          console.warn(`Tree-sitter stopped on a ${language} file and starts again:`, (err as Error).message);
          if (shared.treeSitter === running) shared.treeSitter = undefined;
        }
      }
    }
    if (!spec.regex) return { imports: [], urls: [], parsedBy: "none" };
    return { imports: unique(withRegex(language, content)), urls: HAS_TAGS.has(language) ? tagUrls(content) : [], parsedBy: "regex" };
  }

  return {
    prepare(languages) {
      // It may have failed because the internet was gone for a moment.
      if (current().engineFailed) shared.treeSitter = undefined;
      current();
      for (const language of languages) for (const one of [language, ...(INSIDE[language] ?? [])]) void loadLanguage(one);
    },
    async read(language, content, quick) {
      const refs = await readCode(language, content, quick);
      // CSS names files only inside url() and @import, and tree-sitter already read those.
      if (language === "css" && refs.parsedBy === "tree-sitter") return refs;
      // Skip addresses we already know exactly. Guessing at those could turn a broken link into a working one.
      const known = new Set(refs.urls.map((u) => u.url));
      // A page's layout is in quotes too. It comes first, because a page uses that one and doesn't link to it.
      refs.urls.push(...viewNames(language, content), ...quotedUrls(content, language).filter((u) => !known.has(u.url)));
      return refs;
    },
    note() {
      const { engineFailed, failedLanguages } = current();
      if (engineFailed) return "The code reader couldn't start, so every road on this map is an estimate.";
      if (failedLanguages.size) return `The code reader had trouble with ${[...failedLanguages].join(", ")}, so some of those roads are missing or estimated.`;
      return undefined;
    },
  };
}

/** A piece of a file in another language, and the row it starts on. */
interface Block {
  language: string;
  code: string;
  row: number;
}

/** Blanks out what a grammar can't read. Every line stays where it is, so line numbers keep fitting. */
function prepare(language: string, content: string): { code: string; top?: Block } {
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  // "#if os(iOS)" in the middle of a Swift class makes the grammar lose the whole class.
  if (language === "swift") return { code: content.replace(/^[ \t]*#(if|elseif|else|endif)\b.*$/gm, blank) };
  // "class SHOP_API Cart" in C++: the macro stands for what the compiler needs to know. With it, the class is lost.
  if (language === "cpp") {
    return { code: content.replace(/\b(class|struct)([ \t]+)([A-Z][A-Z\d_]{2,60})(?=[ \t]+[A-Za-z_]\w{0,100}(?:[ \t]+final)?[ \t]*(?:\{|:(?!:)|\r?$))/gm, (_, word: string, space: string, macro: string) => word + space + blank(macro)) };
  }
  // SCSS and Less read like CSS, apart from a few things. `@use "x"` loads a file like `@import "x"` does. A Less
  // mixin call like `.round(4px);` would make the grammar lose the rest of its block. Comments stay comments,
  // so a commented-out import doesn't become a road.
  if (language === "scss" || language === "less") {
    const calls = /^([ \t]*)([.#][\w-]+(?:[.#][\w-]+)*[ \t]*(?:\([^;{}\n]{0,500}\))?[ \t]*(?:!important)?[ \t]*;)/gm;
    return { code: treatUseAsImport(content.replace(calls, (_, indent: string, call: string) => indent + blank(call))) };
  }
  // A page that a server fills in has code between "<%" and "%>". There, "<" means "smaller than", and a quote ends nothing.
  if (language === "html" && content.includes("<%")) return { code: withQuietGaps(content) };
  // An Astro file starts with TypeScript between two "---" lines. The rest reads like HTML.
  const top = language === "astro" && /^(\s*)---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  if (!top) return { code: content };
  const [whole, before, code] = top;
  return { code: blank(whole) + content.slice(whole.length), top: { language: "typescript", code, row: before.split("\n").length } };
}

function withQuietGaps(page: string): string {
  let out = "";
  for (let at = 0; ; ) {
    const open = page.indexOf("<%", at);
    const isNote = open >= 0 && page.startsWith("--", open + 2);
    const close = open < 0 ? -1 : page.indexOf(isNote ? "--%>" : "%>", open + 2);
    if (close < 0) return out + page.slice(at);
    out += page.slice(at, open + 2) + page.slice(open + 2, close).replace(/[<>"']/g, " ");
    at = close;
    if (isNote) {
      out += "  %>";
      at = close + 4;
    }
  }
}

/** JavaScript with types, written for the tool Flow. React itself is, and says so in a note at the top of each file. */
const WITH_FLOW = /^[ \t]{0,9}(?:\/\/|\/?\*)[^\n]{0,200}@flow\b/m;
/**
 * The rules for TypeScript read these types too, except a function that takes a function, without a name for it:
 * "subscribe: (() => void) => () => void". After one of those, they lose the rest of the file. So it gets a name of the same length.
 */
const WITHOUT_NAME = /\((\((?:\w{1,60}(?:, \w{1,60}){0,5})?\) => \w{1,60})\) =>/g;
const withNames = (code: string) => code.replace(WITHOUT_NAME, (_, taken: string) => `(${"_".repeat(taken.length)}) =>`);

const SCRIPTS = new Set(["javascript", "typescript", "tsx"]);
/** In a file with something tree-sitter can't read, "if (ready) { … }" can look like a function called "if". */
const STEERS = /^(if|for|while|switch|catch|with)$/;

/**
 * `@use "config" as cfg with ($a: 1);` becomes `@import "config"` followed by spaces, ending with the same ";".
 * The settings after the name can take many lines, and every line stays where it was.
 */
function treatUseAsImport(code: string): string {
  const parts: string[] = [];
  let done = 0;
  for (const found of code.matchAll(/@(?:use|forward)([ \t]+)("[^"\n]*"|'[^'\n]*')/g)) {
    if (found.index < done) continue;
    let end = found.index + found[0].length;
    // Up to the ";" that ends the statement. Without brackets open, a line break ends it too, as in a comment.
    let depth = 0;
    for (const most = end + 5000; end < code.length && end < most; end++) {
      const c = code[end];
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (depth <= 0 && (c === ";" || c === "\n")) break;
      else if (c === '"' || c === "'") {
        const close = code.indexOf(c, end + 1);
        if (close < 0) break;
        end = close;
      }
    }
    parts.push(code.slice(done, found.index), `@import${found[1]}${found[2]}`, code.slice(found.index + found[0].length, end).replace(/[^\n]/g, " "));
    done = end;
  }
  return parts.join("") + code.slice(done);
}

class TooSlow extends Error {}

/** Real code rarely goes deeper than 50. */
const MAX_DEPTH = 500;

/**
 * True for a file with hundreds of brackets inside each other. It's generated, or made to cause trouble:
 * 20,000 times "a<" makes the engine take 2 GB of memory and crash.
 */
function tooNested(text: string): boolean {
  let brackets = 0;
  let angles = 0;
  let last = "";
  for (const c of text) {
    if (c === "(" || c === "[" || c === "{") brackets++;
    else if ((c === ")" || c === "]" || c === "}") && brackets > 0) brackets--;
    if (c === "<") angles++;
    else if (c === ">" && angles > 0) angles--;
    // "<" also means "smaller than". Those end with the statement, or with the line.
    else if (c === ";" || c === "{" || c === "}" || (c === "\n" && last !== "<" && last !== ",")) angles = 0;
    if (brackets > MAX_DEPTH || angles > MAX_DEPTH) return true;
    if (c !== " " && c !== "\t" && c !== "\r" && c !== "\n") last = c;
  }
  return false;
}

interface TreeResult {
  imports: string[];
  urls: UrlRef[];
  /** Styles and scripts written inside an HTML page. */
  inside: Block[];
  symbols: CodeSymbol[];
}

function withTreeSitter(language: string, loaded: LoadedLanguage, content: string): TreeResult {
  const end = Date.now() + MAX_FILE_MS;
  const late = (): boolean => Date.now() > end;
  const tree = loaded.parser.parse(content, null, { progressCallback: late });
  if (!tree) {
    loaded.parser.reset(); // or the next file would continue where this one stopped
    throw new TooSlow();
  }
  const specs: string[] = [];
  const urls: UrlRef[] = [];
  const inside: TreeResult["inside"] = [];
  const found: FoundSymbol[] = [];
  let listed: Set<string> | undefined; // only looked up when it's needed, and once for the whole file
  try {
    const matches = loaded.query.matches(tree.rootNode, { progressCallback: late });
    if (late()) throw new TooSlow();
    for (const { captures, patternIndex } of matches) {
      const { calls, symbol } = loaded.patterns[patternIndex];
      const get = (name: string) => captures.find((c) => c.name === name)?.node;

      if (symbol) {
        const whole = get("def");
        const text = get("name")?.text;
        const name = !text || !whole ? text : symbol === "part" ? pagePartName(text, whole.text) : symbol !== "function" ? text : language === "cpp" ? plainCppName(plainCName(text) ?? "") : language === "c" ? plainCName(text) : text;
        if (name && STEERS.test(name) && SCRIPTS.has(language) && tree.rootNode.hasError) continue;
        // In Dart the body of a function sits next to its first line, not inside it.
        const last = get("end") ?? whole;
        const helper = get("helper");
        if (helper && name && whole && !isWrappedFunction(name, helper, () => sharesName(name, whole, () => (listed ??= listedExports(content))))) continue;
        if (name && whole && last) found.push({ kind: symbol, name, start: whole.startPosition.row, end: last.endPosition.row });
        continue;
      }

      const fn = get("fn")?.text;
      if (calls && (!fn || !calls.includes(fn))) continue;

      const mod = get("mod");
      if (mod) {
        // Rust: only `mod x;` (no body) points at another file.
        const name = mod.childForFieldName("name")?.text;
        if (name && !mod.childForFieldName("body")) specs.push(`mod:${name}`);
        continue;
      }

      const tag = get("tag"), attr = get("attr"), value = get("value");
      if (tag && attr && value) {
        urls.push(...attributeUrls(tag.text, attr.text, value.text));
        continue;
      }
      const cssUrl = get("url");
      if (cssUrl) {
        urls.push(...attributeUrls("css", "src", unwrapCssUrl(cssUrl.text)));
        continue;
      }
      const css = get("css"), js = get("js"), tsCode = get("ts");
      if (css) inside.push({ language: "css", code: css.text, row: css.startPosition.row });
      if (js) inside.push({ language: "javascript", code: js.text, row: js.startPosition.row });
      if (tsCode) inside.push({ language: "typescript", code: tsCode.text, row: tsCode.startPosition.row });

      const use = get("use");
      if (use) {
        const names = expandUse(use.text);
        specs.push(...(language === "rust" ? names.map((name) => outsideInlineModules(name, use)).filter((n) => n !== "") : names));
        continue;
      }
      const include = get("include");
      if (include) {
        // PHP: require __DIR__ . '/config.php' is a file next to this one, so keep the last string.
        const file = /["']([^"']+)["']\s*\)?\s*$/.exec(include.text)?.[1];
        if (file) specs.push(/__DIR__|__FILE__/.test(include.text) ? `./${file.replace(/^\//, "")}` : file);
        continue;
      }

      const src = get("src")?.text;
      if (!src || /[#@]\{/.test(src)) continue; // "#{$theme}/colors" is only known when the styles are built
      const cleaned = cleanSpec(language, src, fn);
      const name = get("name")?.text;
      if (name && language === "python") {
        // "from . import views" can mean a module: offer both, the resolver keeps what exists.
        specs.push(cleaned.endsWith(".") ? `${cleaned}${name}` : `${cleaned}.${name}`);
      }
      specs.push(cleaned);
    }
  } finally {
    tree.delete();
  }
  return { imports: specs, urls, inside, symbols: arrangeSymbols(found) };
}

/**
 * Rust's `mod tests { use super::*; }` means "the rest of this same file", not the parent module.
 * Each `super` first climbs out of the inline modules around it. Returns "" when it stays in the file.
 */
function outsideInlineModules(name: string, node: Node): string {
  let inline = 0;
  for (let up = node.parent; up; up = up.parent) if (up.type === "mod_item") inline++;
  let rest = name;
  for (; inline > 0; inline--) {
    if (!/^super\b/.test(rest)) return /^(crate|self)\b/.test(rest) || !rest ? rest.replace(/^self\b.*/, "") : rest;
    rest = rest.replace(/^super(::)?/, "");
  }
  if (rest === name || rest.startsWith("super")) return rest;
  return rest ? `self::${rest}` : "";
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
    for (const block of content.matchAll(/^[ \t]*import[ \t]*\(([^)]*)/gm)) {
      for (const m of block[1].matchAll(/"([^"\n]+)"/g)) specs.push(m[1]);
    }
  }
  if (language === "python") {
    // "from . import views" style: add the module-or-name form too, as tree-sitter does.
    for (const m of content.matchAll(/^[ \t]*from[ \t]+([\w.]+)[ \t]+import[ \t]+\(?([\w ,]+)/gm)) {
      for (const name of m[2].split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
        specs.push(m[1].endsWith(".") ? `${m[1]}${name}` : `${m[1]}.${name}`);
      }
    }
  }
  return specs;
}

function unique(list: string[]): string[] {
  return [...new Set(list.filter(Boolean))];
}
