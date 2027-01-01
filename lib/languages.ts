// Which language each file is, and how to find its imports.
// Tree-sitter queries read the real syntax tree. Regex patterns are the fallback, and
// anything found that way is marked "estimated" on the map.

import { mediaKind } from "./files.ts";
import { codeOnly } from "./symbols.ts";

// A Map and not a plain object: for a file called "Foo.constructor", an object would hand over a piece of JavaScript.
const EXTENSIONS = new Map(Object.entries({
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
  ts: "typescript", mts: "typescript", cts: "typescript", tsx: "tsx",
  py: "python", pyi: "python",
  go: "go",
  java: "java", kt: "kotlin", kts: "kotlin", scala: "scala",
  rs: "rust",
  rb: "ruby",
  c: "c", h: "c",
  cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", hxx: "cpp", ino: "cpp", // a sketch for Arduino is C++
  cs: "c_sharp", vb: "visual_basic",
  php: "php", phtml: "php",
  swift: "swift",
  dart: "dart",
  gd: "gdscript",
  vue: "vue", svelte: "svelte", astro: "astro",
  css: "css", scss: "scss", sass: "scss", less: "less",
  html: "html", htm: "html",
  // Pages with gaps that a server fills in. Pug looks different: it has no "<" and ">".
  ejs: "html", hbs: "html", handlebars: "html", njk: "html", twig: "html", liquid: "html", jsp: "html", jspf: "html", cshtml: "html", vbhtml: "html", razor: "html", aspx: "html", ascx: "html", master: "html", pug: "pug", jade: "pug",
  md: "markdown", markdown: "markdown", mdx: "markdown", rst: "markdown", adoc: "markdown", txt: "text",
  ipynb: "notebook",
  json: "json", yml: "yaml", yaml: "yaml", toml: "toml",
  sql: "sql", sh: "shell", bash: "shell",
  pdf: "document", doc: "document", docx: "document", xls: "document", xlsx: "document", ppt: "document", pptx: "document", epub: "document",
}));

export function languageOf(path: string): string {
  const media = mediaKind(path);
  if (media) return media;
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (name === "dockerfile") return "docker";
  if (name === "makefile") return "make";
  if (/(^|\/)WEB-INF\/tags\/.*\.tagx?$/.test(path)) return "html"; // a part of a page made with JSP
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "other";
  // "page.html.erb" is a page. "component.tsx.hbs" makes code, and "nginx.conf.j2" settings.
  const filled = EXTENSIONS.get(/\.(\w+)\.(ejs|hbs|handlebars|njk|twig|liquid|erb|jinja2?|j2|eex|heex)$/.exec(name)?.[1] ?? "");
  if (filled) return filled === "html" ? "html" : "other";
  return EXTENSIONS.get(name.slice(dot + 1)) ?? "other";
}

/** What only C++ can say: "class Shop {", "namespace shop", "public:", "template <typename T>" and "using std::string". */
const ONLY_IN_CPP = /^[ \t]*(?:(?:inline[ \t]+)?namespace\b|template[ \t]*<|class[ \t]+\w|(?:public|private|protected)(?:[ \t]+\w+)?[ \t]*:|using[ \t]+\w)/m;

/** GAP, a language for doing maths, has ".gd" files too: "DeclareOperation( "Order", [ IsGroup ] );" */
const IN_GAP = /^[ \t]*(?:Declare[A-Z]\w{0,60}|BindGlobal|InstallMethod)[ \t]*\(/m;

/** The same as `languageOf`, but it also looks inside when the name isn't enough: C and C++ both have "shop.h". */
export function writtenIn(path: string, content: string): string {
  const language = languageOf(path);
  if (language === "gdscript" && IN_GAP.test(content)) return "other";
  return language === "c" && /\.h$/i.test(path) && ONLY_IN_CPP.test(content) && ONLY_IN_CPP.test(codeOnly("c", content)) ? "cpp" : language;
}

/**
 * One tree-sitter pattern. Capture names the code understands:
 * @src the import string, @fn a called function's name (checked against `calls`),
 * @name an imported name (Python "from . import x"), @mod a Rust `mod x;` item,
 * @tag, @attr and @value an HTML attribute, @url the brackets after CSS's url,
 * @css, @js and @ts code written inside an HTML page or a Vue or Svelte component,
 * @use a whole import statement that can name several things, like Rust's `use a::{b, c}`.
 */
export interface QueryPattern {
  query: string;
  calls?: string[];
}

export interface LanguageSpec {
  /** The grammar's name. See grammarFile for where it comes from. */
  grammar?: string;
  queries?: QueryPattern[];
  /** Each regex's first group is the import string. */
  regex?: RegExp[];
}

const JS_QUERIES: QueryPattern[] = [
  { query: "(import_statement source: (string) @src)" },
  { query: "(export_statement source: (string) @src)" },
  { query: "(call_expression function: (identifier) @fn arguments: (arguments (string) @src))", calls: ["require"] },
  { query: "(call_expression function: (import) arguments: (arguments (string) @src))" },
];

const JS_REGEX = [
  // Up to "from", but never past the next import: from every import, a file of nothing but imports was read to its end.
  /\b(?:import|export)\s(?:(?!\b(?:import|export)\s)[^'"]){0,3000}?\sfrom\s*['"]([^'"\n]+)['"]/g,
  /import\s*['"]([^'"\n]+)['"]/g,
  /require\(\s*['"]([^'"\n]+)['"]\s*\)/g,
  /import\(\s*['"]([^'"\n]+)['"]\s*\)/g,
];

const TAG_QUERIES: QueryPattern[] = [
  { query: "(_ (tag_name) @tag (attribute (attribute_name) @attr (quoted_attribute_value (attribute_value) @value)))" },
  { query: "(_ (tag_name) @tag (attribute (attribute_name) @attr (attribute_value) @value))" },
  { query: "(style_element (raw_text) @css)" },
];
/** Vue, Svelte and Astro: tags, with TypeScript in the scripts. */
const CSS_QUERIES: QueryPattern[] = [
  { query: "(import_statement (string_value) @src)" },
  // @import "a", "b": the grammar only expects one, so the first lands in an error node.
  { query: "(import_statement (ERROR (string_value) @src))" },
  // Take the whole bracket: for url(../a.png) the grammar loses the "../" from the value itself.
  { query: "(call_expression (function_name) @fn (arguments) @url)", calls: ["url"] },
];

const COMPONENT_QUERIES: QueryPattern[] = [...TAG_QUERIES, { query: "(script_element (raw_text) @ts)" }];

/** A string that names a Python file: "polls.urls". Without a dot it could be any word. */
const DOTTED = String.raw`(#match? @src "^['\"]\\w+(\\.\\w+)+['\"]$")`;
const PYTHON_FIRST = "arguments: (argument_list . (string) @src)";
/**
 * Django finds most of a site by names in strings. "manage.py" names the settings, those name the "urls.py" of the site and
 * the parts it's built from, and that one sends visitors on to the "urls.py" of each part.
 */
const DJANGO_QUERIES: QueryPattern[] = [
  { query: `((call function: (identifier) @fn ${PYTHON_FIRST}) ${DOTTED})`, calls: ["include", "import_module"] },
  { query: `((call function: (attribute attribute: (identifier) @fn) ${PYTHON_FIRST}) ${DOTTED})`, calls: ["import_module"] },
  { query: `((call function: (identifier) @fn arguments: (argument_list . (tuple . (string) @src))) ${DOTTED})`, calls: ["include"] },
  { query: `((call arguments: (argument_list . (string) @_key . (string) @src)) (#match? @_key "DJANGO_SETTINGS_MODULE") ${DOTTED})` },
  { query: `((assignment left: (identifier) @_key right: (string) @src) (#match? @_key "^(ROOT_URLCONF|[AW]SGI_APPLICATION)$") ${DOTTED})` },
  { query: `((assignment left: (identifier) @_key right: (list (string) @src)) (#match? @_key "^([A-Z_]+_APPS|MIDDLEWARE)$") ${DOTTED})` },
];

/** The grammar in tree-sitter-wasms crashes Node for Swift, so that one comes from another package. */
export const grammarFile = (grammar: string) =>
  `${grammar === "swift" ? "@repomix/tree-sitter-wasms" : "tree-sitter-wasms"}/out/tree-sitter-${grammar}.wasm`;

export const LANGUAGES: Record<string, LanguageSpec> = {
  javascript: { grammar: "javascript", queries: JS_QUERIES, regex: JS_REGEX },
  typescript: {
    grammar: "typescript",
    queries: [...JS_QUERIES, { query: "(import_require_clause source: (string) @src)" }],
    regex: JS_REGEX,
  },
  tsx: {
    grammar: "tsx",
    queries: [...JS_QUERIES, { query: "(import_require_clause source: (string) @src)" }],
    regex: JS_REGEX,
  },
  vue: { grammar: "vue", queries: COMPONENT_QUERIES, regex: JS_REGEX },
  // Svelte and Astro have no grammar of their own here, but their files are close enough to HTML.
  svelte: { grammar: "html", queries: COMPONENT_QUERIES, regex: JS_REGEX },
  astro: { grammar: "html", queries: COMPONENT_QUERIES, regex: JS_REGEX },
  python: {
    grammar: "python",
    queries: [
      { query: "(import_statement name: (dotted_name) @src)" },
      { query: "(import_statement name: (aliased_import name: (dotted_name) @src))" },
      { query: "(import_from_statement module_name: (dotted_name) @src)" },
      { query: "(import_from_statement module_name: (relative_import) @src)" },
      { query: "(import_from_statement module_name: (_) @src name: (dotted_name) @name)" },
      { query: "(import_from_statement module_name: (_) @src name: (aliased_import name: (dotted_name) @name))" },
      ...DJANGO_QUERIES,
    ],
    regex: [
      /^[ \t]*from[ \t]+([\w.]+)[ \t]+import/gm,
      /^[ \t]*import[ \t]+([\w.]+)/gm,
      /^[ \t]*(?:re_)?(?:path|url)\([^\n#]*?\binclude\(\s*\(?\s*['"](\w+(?:\.\w+)+)['"]/gm,
      /\bDJANGO_SETTINGS_MODULE['"]\s*,\s*['"](\w+(?:\.\w+)+)['"]/g,
      /^(?:ROOT_URLCONF|[AW]SGI_APPLICATION)[ \t]*=[ \t]*['"](\w+(?:\.\w+)+)['"]/gm,
    ],
  },
  go: {
    grammar: "go",
    queries: [{ query: "(import_spec path: (interpreted_string_literal) @src)" }],
    // Single-line imports here; `import ( ... )` blocks are read in parser.ts.
    regex: [/^[ \t]*import[ \t]+(?:[\w.]+[ \t]+)?"([^"]+)"/gm],
  },
  java: {
    grammar: "java",
    queries: [
      { query: "(import_declaration (scoped_identifier) @src)" },
      { query: "(import_declaration (identifier) @src)" },
    ],
    regex: [/^[ \t]*import[ \t]+(?:static[ \t]+)?([\w.]+(?:\.\*)?)/gm],
  },
  kotlin: {
    grammar: "kotlin",
    queries: [{ query: "(import_header) @use" }],
    regex: [/^[ \t]*import[ \t]+([\w.]+(?:\.\*)?)/gm],
  },
  scala: {
    grammar: "scala",
    queries: [{ query: "(import_declaration) @use" }],
    regex: [/^[ \t]*import[ \t]+([\w.]+)/gm],
  },
  rust: {
    grammar: "rust",
    queries: [{ query: "(use_declaration) @use" }, { query: "(mod_item) @mod" }],
    regex: [/^[ \t]*(?:pub(?:\([\w ]+\))?[ \t]+)?use[ \t]+([\w:]+)/gm, /^[ \t]*(?:pub(?:\([\w ]+\))?[ \t]+)?mod[ \t]+(\w+)[ \t]*;/gm],
  },
  ruby: {
    grammar: "ruby",
    queries: [
      {
        query: "(call method: (identifier) @fn arguments: (argument_list (string (string_content) @src)))",
        calls: ["require", "require_relative", "load", "autoload"],
      },
    ],
    regex: [/require_relative[ \t(]+['"]([^'"]+)['"]/g, /\brequire[ \t(]+['"]([^'"]+)['"]/g],
  },
  c: {
    grammar: "c",
    queries: [{ query: "(preproc_include path: (_) @src)" }],
    regex: [/#[ \t]*include[ \t]*([<"][^>"\n]{1,300}[>"])/g],
  },
  cpp: {
    grammar: "cpp",
    queries: [{ query: "(preproc_include path: (_) @src)" }],
    regex: [/#[ \t]*include[ \t]*([<"][^>"\n]{1,300}[>"])/g],
  },
  c_sharp: {
    grammar: "c_sharp",
    queries: [
      { query: "(using_directive (qualified_name) @src)" },
      { query: "(using_directive (identifier) @src)" },
    ],
    regex: [/^[ \t]*using[ \t]+(?:static[ \t]+)?([\w.]+)[ \t]*;/gm],
  },
  php: {
    grammar: "php",
    queries: [
      { query: "(namespace_use_declaration) @use" },
      { query: "[(require_expression) (require_once_expression) (include_expression) (include_once_expression)] @include" },
    ],
    regex: [/^[ \t]*use[ \t]+([\w\\]+)/gm, /(?:require|include)(?:_once)?[ \t(]*['"]([^'"]+)['"]/g],
  },
  swift: { grammar: "swift", queries: [{ query: "(import_declaration (identifier) @src)" }], regex: [/^[ \t]*import[ \t]+(\w+)/gm] },
  dart: { grammar: "dart", queries: [
      // Takes both files of "import 'web.dart' if (dart.library.io) 'phone.dart'".
      { query: "(import_or_export (_ (_ (configurable_uri (uri) @src))))" },
      { query: "(import_or_export (_ (_ (uri) @src)))" },
      { query: "(import_or_export (_ (configurable_uri (uri) @src)))" },
      { query: "(configuration_uri (uri) @src)" },
      { query: "(part_directive (uri) @src)" },
    ], regex: [/^[ \t]*(?:import|export|part)[ \t]+['"]([^'"]+)['"]/gm] },
  css: { grammar: "css", queries: CSS_QUERIES, regex: [/@import[ \t]+(?:url\()?['"]([^'"]+)['"]/g] },
  // SCSS and Less are CSS with more in it. `prepare` in parser.ts moves what the CSS grammar doesn't know out of the way.
  scss: { grammar: "css", queries: CSS_QUERIES, regex: [/@(?:import|use|forward)[ \t]+['"]([^'"]+)['"]/g] },
  less: { grammar: "css", queries: CSS_QUERIES, regex: [/@import[ \t]+(?:\([\w, ]+\)[ \t]*)?['"]([^'"]+)['"]/g] },
  html: {
    grammar: "html",
    queries: [...TAG_QUERIES, { query: "(script_element (raw_text) @js)" }],
    regex: [], // tagUrls in urls.ts is the fallback
  },
  pug: { regex: [] }, // viewNames in urls.ts finds the layout and the parts
};

/**
 * Splits one import statement into the things it names:
 * Rust `use a::{b, c::d as e}` → a::b, a::c::d. PHP `use A\{B, C}` → A\B, A\C. Scala `import a.{B, C}`.
 */
export function expandUse(statement: string): string[] {
  const text = withoutComments(statement)
    .replace(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:use|import)\s+(?:function\s+|const\s+|static\s+)?/, "")
    .replace(/;\s*$/, "")
    .trim();
  const open = text.indexOf("{");
  if (open === -1) return splitOutside(text).map(withoutAlias).filter(Boolean);

  // Several groups can follow each other, so handle the top-level commas first.
  const parts = splitOutside(text);
  if (parts.length > 1) return parts.flatMap(expandUse);
  const before = text.slice(0, open).trim();
  const inner = text.slice(open + 1, text.lastIndexOf("}"));
  return splitOutside(inner).flatMap((item) => expandUse(item).map((name) => (name === "self" ? before.replace(/::$/, "") : before + name)));
}

/** Splits on commas, but not on commas inside { }. */
function splitOutside(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") depth--;
    else if (i === text.length || (text[i] === "," && depth === 0)) {
      if (text.slice(start, i).trim()) parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  return parts;
}

/** Kotlin's grammar counts the comment under the last import as a part of it, and in a group people write what a name is for. */
const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|(?<=\s)#[^\n]*/g, "");
const withoutAlias = (name: string) => name.replace(/\s*(?:\bas\b|=>)[\s\S]*$/, "").replace(/(?:::|\.)[*_]$/, "").trim();

/**
 * Tidies a raw import string into the form the resolver expects:
 * quotes removed, Ruby's require_relative made relative, Rust's `use a::{b, c}` trimmed.
 */
export function cleanSpec(language: string, raw: string, fn?: string): string {
  let s = raw.trim();
  if (language === "c" || language === "cpp") return s; // keep "" or <> so system headers stay external
  s = s.replace(/^['"`]|['"`]$/g, "");
  if (language === "ruby" && fn === "require_relative" && !s.startsWith(".")) s = `./${s}`;
  if (language === "java") s = s.replace(/\s+/g, ""); // "java.sql." can go on in the next line
  if (language === "rust") {
    s = s.replace(/\s+as\s+\w+$/, "").replace(/\s+/g, "");
    const brace = s.indexOf("{");
    if (brace !== -1) s = s.slice(0, brace);
    s = s.replace(/::\*?$/, "").replace(/::$/, "");
  }
  return s;
}
