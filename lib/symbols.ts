// Finds the functions, classes and other named parts inside a file. In the city these are the
// floors of a building. They also show which files use each other without an import.
import type { Node } from "web-tree-sitter";
import type { CodeSymbol, SymbolKind } from "./types.ts";

/**
 * Tree-sitter patterns per kind of symbol. @name is its name, @def the whole piece of code,
 * and @end the part it ends with, when that isn't inside @def. With a @helper, `isWrappedFunction` has the last word.
 * "container" holds other symbols without being one itself, like Rust's `impl`.
 */
type SymbolQueries = Partial<Record<SymbolKind | "container", string[]>>;

const def = (node: string, name = "name: (_) @name") => `(${node} ${name}) @def`;

const FUNCTION = "[(arrow_function) (function_expression)]";
const NAMED = [
  (value: string) => `(variable_declarator name: (identifier) @name value: ${value}) @def`,
  (value: string) => `(assignment_expression left: (member_expression property: (property_identifier) @name) right: ${value}) @def`,
];
// A function that's handed to a helper first: "exports.login = asyncHandler(async (req, res) => {})" in a server,
// and "const Button = memo(forwardRef((props, ref) => {}))" in React.
const WRAPPED = [FUNCTION, `(call_expression arguments: (arguments ${FUNCTION}))`].map((inner) => `(call_expression arguments: (arguments ${inner})) @helper`);

/** Helpers that a server puts around the code for each request: asyncHandler, expressAsyncHandler, catchAsync, tryCatch. */
const AROUND_REQUESTS = /^async|Async|^(try|catch|wrap)[A-Z]/;
/** What these make is a value, a timer, or a page that's fetched later: not a function of this file. */
const MAKES_VALUE = /^(computed|signal|atom|effect|ref|shallowRef|reactive|createContext|set(Timeout|Interval|Immediate)|lazy\w*|defineAsyncComponent)$/;
const MEMBER_HELPERS = /^(React\.(memo|forwardRef|cache)|(_|lodash)\.(debounce|throttle|memoize|once|curry))$/;

/**
 * Whether the thing with this name is the function inside `call`. "const names = list.map((x) => x.name)" is a value.
 * So is "const calls = countCalls(() => {})" somewhere in a test, so a plain name only counts when other files get it too.
 */
export function isWrappedFunction(name: string, call: Node, isShared: () => boolean): boolean {
  let around = false;
  for (let next: Node | null = call; next; ) {
    const helper = next.childForFieldName("function");
    if (!helper || !(helper.type === "identifier" ? !MAKES_VALUE.test(helper.text) : MEMBER_HELPERS.test(helper.text))) return false;
    around ||= AROUND_REQUESTS.test(helper.text);
    const [first, second]: (Node | null)[] = (next.childForFieldName("arguments")?.namedChildren ?? []).filter((n) => n?.type !== "comment");
    const inside: Node | null = first?.type === "string" ? second : first; // createAsyncThunk("cart/add", async () => {})
    if (inside?.type === "call_expression") {
      next = inside;
      continue;
    }
    if (inside?.type !== "arrow_function" && inside?.type !== "function_expression") return false;
    // "const Home = lazy(() => import('./Home'))" is only the way to another file.
    if (/^import\b/.test(inside.childForFieldName("body")?.text.slice(0, 7) ?? "")) return false;
    return around || /^[A-Z]\w*[a-z]/.test(name) || isShared();
  }
  return false;
}

/** The names in a list like "export { login, logout }" or "module.exports = { login }", for a whole file. */
export const listedExports = (content: string): Set<string> =>
  new Set([...content.matchAll(/\bexport\s{0,9}\{([^}]{0,5000})\}|\bmodule\.exports\s{0,9}=\s{0,9}(?:\{([^}]{0,5000})\}|(\w+))|\bexport\s{1,9}default\s{1,9}(\w+)/g)]
    .flatMap((found) => found.slice(1).flatMap((names) => names?.split(/\W+/) ?? [])));

/** True when a JavaScript file hands this name to other files, right there or in such a list. */
export function sharesName(name: string, def: Node, listed: () => Set<string>): boolean {
  if (def.type === "assignment_expression") return /\bexports$/.test(def.childForFieldName("left")?.childForFieldName("object")?.text ?? "");
  if (def.parent?.parent?.type === "export_statement") return true;
  return listed().has(name);
}

const JS_SYMBOLS: SymbolQueries = {
  function: [
    def("function_declaration"),
    def("generator_function_declaration"),
    // const save = () => {} and exports.save = function () {}
    ...NAMED.flatMap((named) => [FUNCTION, ...WRAPPED].map(named)),
  ],
  class: [def("class_declaration")],
  method: [def("method_definition")],
};
const TS_SYMBOLS: SymbolQueries = {
  ...JS_SYMBOLS,
  class: [def("class_declaration"), def("abstract_class_declaration")],
  type: [def("interface_declaration"), def("type_alias_declaration"), def("enum_declaration")],
};
const C_FUNCTIONS = [
  "(function_definition declarator: (function_declarator declarator: (_) @name)) @def",
  "(function_definition declarator: (pointer_declarator declarator: (function_declarator declarator: (_) @name))) @def",
];

// The parts of a web page someone would point at: its header, a section, a form. A div only when it has an id,
// like the <div id="app"> that a whole app is drawn into. The names are written in `pagePartName`.
const PAGE_PARTS: SymbolQueries = {
  part: [
    '((element (start_tag (tag_name) @name)) @def (#match? @name "^(header|nav|main|section|article|aside|footer|form|dialog)$"))',
    '((element (start_tag (tag_name) @name (attribute (attribute_name) @_attr))) @def (#eq? @name "div") (#eq? @_attr "id"))',
  ],
};

/**
 * "section#pricing" when it has an id, else the heading inside it: section "Our team".
 * Then its label for screen readers, then its first class. Only the plain tag when none of them is there.
 */
export function pagePartName(tag: string, html: string): string {
  const start = html.slice(0, html.indexOf(">") + 1);
  const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(start)?.slice(1).find((v) => v !== undefined)?.trim();
  const words = (text: string) => text.replace(/<[^>]*>/g, " ").replace(/&\w+;/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  const id = attribute("id");
  if (id && !/[{<]/.test(id)) return `${tag}#${id}`; // "{id}" and "<%= id %>" are filled in later
  // Its own heading, not one of a section inside it: <main><section><h2>Prices</h2> isn't a main called "Prices".
  // Nor the title of the first item in a list: a list of projects isn't called after the first project.
  const inner = html.slice(start.length, 4000);
  const found = /<h[1-6][^>]*>([\s\S]{0,300}?)<\/h[1-6]>/i.exec(inner);
  const nested = /<(header|nav|main|section|article|aside|footer|form|dialog|ul|ol|table)\b/i.exec(inner);
  const heading = found && (!nested || nested.index > found.index) ? found[1] : undefined;
  const label = (heading && words(heading)) || attribute("aria-label");
  if (label && !/[{<]/.test(label)) return `${tag} "${label}"`;
  const action = tag === "form" && attribute("action"); // where a form sends what you type
  if (action && /^[\w./~-]/.test(action) && action.length <= 40 && !action.includes("{")) return `form ${action}`;
  const first = attribute("class")?.split(/\s+/)[0];
  return first && /^[\w-]+$/.test(first) ? `${tag}.${first}` : tag;
}

const DART_SIGNATURES = ["function_signature", "getter_signature", "setter_signature"];

export const SYMBOL_QUERIES: Record<string, SymbolQueries> = {
  javascript: JS_SYMBOLS,
  html: PAGE_PARTS,
  svelte: PAGE_PARTS,
  astro: PAGE_PARTS,
  vue: PAGE_PARTS,
  typescript: TS_SYMBOLS,
  tsx: TS_SYMBOLS,
  python: { function: [def("function_definition")], class: [def("class_definition")] },
  go: { function: [def("function_declaration")], method: [def("method_declaration")], type: [def("type_spec")] },
  java: {
    class: [def("class_declaration"), def("record_declaration")],
    type: [def("interface_declaration"), def("enum_declaration")],
    method: [def("method_declaration"), def("constructor_declaration")],
  },
  kotlin: {
    function: [def("function_declaration", "(simple_identifier) @name")],
    class: [def("class_declaration", "(type_identifier) @name"), def("object_declaration", "(type_identifier) @name")],
  },
  scala: { function: [def("function_definition")], class: [def("class_definition"), def("object_definition")], type: [def("trait_definition")] },
  rust: {
    function: [def("function_item")],
    class: [def("struct_item")],
    type: [def("enum_item"), def("trait_item")],
    container: [def("impl_item", "type: (_) @name")],
  },
  ruby: { method: [def("method"), def("singleton_method")], class: [def("class"), def("module")] },
  c: { function: C_FUNCTIONS, type: ["(struct_specifier name: (_) @name body: (_)) @def"] },
  cpp: {
    function: C_FUNCTIONS,
    class: ["(class_specifier name: (_) @name body: (_)) @def", "(struct_specifier name: (_) @name body: (_)) @def"],
  },
  c_sharp: {
    class: [def("class_declaration"), def("record_declaration"), def("struct_declaration")],
    type: [def("interface_declaration"), def("enum_declaration")],
    method: [def("method_declaration"), def("constructor_declaration")],
  },
  php: {
    function: [def("function_definition")],
    class: [def("class_declaration")],
    type: [def("interface_declaration"), def("trait_declaration"), def("enum_declaration")],
    method: [def("method_declaration")],
  },
  swift: {
    function: [
      def("function_declaration", "name: (simple_identifier) @name"),
      // In SwiftUI a screen is "var body: some View { ... }", so a property with code inside counts as well.
      "(property_declaration name: (pattern (simple_identifier) @name) computed_value: (_)) @def",
    ],
    class: ["class", "struct", "actor"].map((word) => `(class_declaration declaration_kind: "${word}" name: (_) @name) @def`),
    type: [
      '(class_declaration declaration_kind: "enum" name: (_) @name) @def',
      def("protocol_declaration"),
      def("typealias_declaration", "name: (type_identifier) @name"),
    ],
    method: [def("init_declaration", 'name: "init" @name'), def("protocol_function_declaration", "name: (simple_identifier) @name")],
    container: ['(class_declaration declaration_kind: "extension" name: (_) @name) @def'],
  },
  dart: {
    function: [
      ...DART_SIGNATURES.map((node) => `(program (${node} name: (_) @name) @def . (function_body) @end)`),
      "(static_final_declaration (identifier) @name (function_expression)) @def",
    ],
    class: [def("class_definition"), def("mixin_declaration", ". (mixin) . (identifier) @name")],
    type: [def("enum_declaration"), def("extension_declaration"), def("extension_type_declaration"), def("type_alias", ". (type_identifier) @name")],
    method: [
      ...DART_SIGNATURES.map((node) => `(_ (method_signature (${node} name: (_) @name)) @def . (function_body) @end)`),
      "(declaration (function_signature name: (_) @name)) @def", // without a body, for subclasses to fill in
    ],
  },
};

/**
 * The name of a function in C++ without what stands around it. Some write "BST_Node:: BST_Node". After a word from a macro,
 * "SPDLOG_INLINE std::tm localtime(…)", the grammar takes the type for a part of the name.
 */
export function plainCppName(text: string): string {
  const name = text.slice(0, 300).replace(/\s+/g, " ").replace(/ ?:: ?/g, "::");
  const last = Math.max(name.lastIndexOf(" "), name.lastIndexOf("&"), name.lastIndexOf("*")) + 1;
  return /\boperator\b/.test(name) || !/^[\w~:]+$/.test(name.slice(last)) ? name : name.slice(last); // "Pair<int, bool>::first" stays whole
}

/**
 * In C a name can have brackets: "void (luaL_register)(lua_State *L)" in Lua, and "STB_SPRINTF_DECORATE(vsprintf)" where
 * a macro adds something to it. "int (*Create)(Context *c)" is a place for a function, and not one itself: that has no name here.
 */
export function plainCName(text: string): string | undefined {
  const name = text.slice(0, 300);
  if (/^[\w\s*]*\(\s*\*/.test(name)) return undefined;
  return /^[\w\s*]*\(\s*(\w+)\s*\)$/.exec(name)?.[1] ?? text;
}

/** One thing a symbol pattern found, before sorting out what sits inside what. */
export interface FoundSymbol {
  kind: SymbolKind | "container";
  name: string;
  start: number;
  end: number;
}

/** Enough for any readable file. Generated code can have thousands. */
const MAX_SYMBOLS = 200;

/**
 * Orders the symbols and works out what's inside what. Small helpers hidden inside another
 * function are left out: they're details, not floors.
 */
export function arrangeSymbols(found: FoundSymbol[]): CodeSymbol[] {
  const sorted = [...found].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: CodeSymbol[] = [];
  const around: FoundSymbol[] = [];
  for (const symbol of sorted) {
    while (around.length && around[around.length - 1].end < symbol.start) around.pop();
    // A one-line "class A { run() {} }" starts and ends on the same line, so compare ranges too.
    const parent = around[around.length - 1];
    const insideFunction = around.some((s) => s.kind === "function" || s.kind === "method");
    around.push(symbol);
    if (symbol.kind === "container" || insideFunction) continue;
    if (out.length >= MAX_SYMBOLS) break;
    out.push({
      name: symbol.name,
      // A function inside a class is a method, whatever the language calls it.
      kind: parent && symbol.kind === "function" ? "method" : symbol.kind,
      line: symbol.start + 1,
      lines: symbol.end - symbol.start + 1,
      ...(parent ? { in: parent.name } : {}),
    });
  }
  return out;
}

/**
 * Languages where files use each other's names without importing the file:
 * "folder" = files in the same folder see each other, "project" = names work everywhere.
 */
export const NAME_SCOPE: Record<string, "folder" | "project"> = {
  go: "folder", java: "folder", kotlin: "folder", scala: "folder", php: "folder",
  c_sharp: "project", ruby: "project", swift: "project",
};

// Strings and comments are found in one go, whichever starts first: a quote inside a comment is no string.
// Every ending is optional ("?" or "|$"), so text that never closes one can't make the search slow.
const BLOCK_STRING = String.raw`"""[\s\S]*?(?:"""|$)`;
const STRING = String.raw`"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?`;
const COMMENT = String.raw`/\*[\s\S]*?(?:\*/|$)|//[^\n]*`;
const NOT_CODE: Record<string, RegExp> = {
  go: new RegExp("`[^`]*`?|" + `${STRING}|${COMMENT}`, "g"),
  javascript: new RegExp("`[^`]*`?|" + `${STRING}|${COMMENT}`, "g"),
  ruby: new RegExp(`${STRING}|#(?!\\{)[^\\n]*`, "g"),
  php: new RegExp(`${STRING}|${COMMENT}|#[^\\n]*`, "g"),
  // C# has strings like @"C:\" where the backslash means nothing.
  c_sharp: new RegExp(`${BLOCK_STRING}|@"(?:[^"]|"")*"?|${STRING}|${COMMENT}`, "g"),
};
const NOT_CODE_ELSEWHERE = new RegExp(`${BLOCK_STRING}|${STRING}|${COMMENT}`, "g");

/** Import lines are followed exactly elsewhere. Here their words ("api" in org.x.api) would only confuse. */
const IMPORT_LINES: Record<string, RegExp> = {
  c_sharp: /^[ \t]*(?:global[ \t]+)?using[ \t]+[\w. \t=]+;/gm,
};
const IMPORT_LINES_ELSEWHERE = /^[ \t]*(?:import|package)[ \t].*$/gm;

/** Comments and strings can mention a name without using it, so they're blanked out first. */
export function codeOnly(language: string, content: string): string {
  const code = content.replace(NOT_CODE[language] ?? NOT_CODE_ELSEWHERE, (found) => {
    if (/^[/#]/.test(found)) return "";
    // A quote without a partner isn't a string, like the one in "don't" on a PHP page.
    const loose = /^(["'])(?!\1\1)/.test(found) && (found.length === 1 || found.at(-1) !== found[0]);
    return loose ? found : '""';
  });
  return language === "php" ? withoutPhpImports(code) : code.replace(IMPORT_LINES[language] ?? IMPORT_LINES_ELSEWHERE, "");
}

/** Only in React's way of writing can a tag follow right after "return" or "=>". */
const HANDS_BACK_A_TAG = /(?:\breturn|=>)\s*(?:\(\s*)?<(?:[A-Za-z][\w.:-]*[\s/>]|>)/;
/** True for a JavaScript file that draws a part of the screen. "App.jsx" says so by its name, and "App.js" only inside. */
export const drawsWithReact = (path: string, content: string): boolean =>
  /\.jsx$/i.test(path) || (HANDS_BACK_A_TAG.test(content) && HANDS_BACK_A_TAG.test(codeOnly("javascript", content)));

/**
 * Takes out "use App\Models\User;", which can span lines ("use App\{ Cart, Price };"), in one pass. A pattern
 * that looked ahead for the semicolon from every line took 20 seconds on a file made of "use x" lines.
 * PHP also uses a trait inside a class with "use Name;". Only a name with a backslash is an import.
 */
function withoutPhpImports(code: string): string {
  let out = "", kept = 0, after = 0, semicolon = -Infinity;
  for (const m of code.matchAll(/^[ \t]*use[ \t]/gm)) {
    if (m.index < after) continue; // inside the statement before it
    if (semicolon < m.index) {
      const next = code.indexOf(";", m.index);
      semicolon = next < 0 ? Infinity : next; // found once for all the lines before it
    }
    const end = m.index + m[0].length;
    if (semicolon - end > 2000) continue;
    after = semicolon + 1;
    if (!code.slice(end, semicolon).includes("\\")) continue;
    out += code.slice(kept, m.index);
    kept = after;
  }
  return out + code.slice(kept);
}

/** Parts of a screen in Apple's SwiftUI. "List { … }" and "Label("Home", …)" are those, also in a project with its own type List. */
const SWIFT_UI = /^(List|Form|Section|Group|Menu|Label|Link|Table|Grid|Button|Image|Text|Color)$/;

/** Names used on their own, like `Context` or `save(`. `pkg.Save` and `Rack::Request` are kept apart as qualified names. */
export function usedNames(language: string, code: string): { plain: Set<string>; qualified: Set<string> } {
  const plain = new Set<string>();
  const qualified = new Set<string>();
  // Rack::Protection::Base gives "Rack::Protection" and "Protection::Base".
  for (const [chain] of code.matchAll(/\b[A-Z]\w*(?:::[A-Z]\w*)+/g)) {
    const parts = chain.split("::");
    for (let i = 1; i < parts.length; i++) qualified.add(`${parts[i - 1]}::${parts[i]}`);
  }
  for (const m of code.matchAll(/(\b[A-Za-z_]\w*(?:\.|::))?\b([A-Za-z_]\w{2,})\b(\s*\()?/g)) {
    const [, owner, name, call] = m;
    const after = code.slice(m.index + m[0].length, m.index + m[0].length + 24);
    const before = code.slice(Math.max(0, m.index - 12), m.index);
    // "Data any" in a Go struct, "Data: value" and "Data = value" give something that name. They don't
    // use it. But in Kotlin's "fun wait(): Timeout = ..." the name after the colon is a type being used.
    if (!owner && !call && !/:\s*$/.test(before)) {
      if (/^\s*(:(?!:)|=(?![=>]))/.test(after)) continue;
      if (language === "c_sharp" && /^\s*=>/.test(after)) continue;
      if (language === "go" && /^[ \t]+[\w*[]/.test(after) && /(^|\n)[ \t]+$/.test(before)) continue;
    }
    // In PHP's "namespace App\Handler;" and "new \DateTime", the name is a part of a longer one.
    if (language === "php" && (code[m.index - 1] === "\\" || code[m.index + m[0].length] === "\\" || /\bnamespace\s$/.test(before))) continue;
    if (language === "c_sharp" && !owner) {
      // [Test] above a method means the class TestAttribute, and List<Order> isn't a class List that takes no type.
      const other = /(^|[\n\]])\s*\[$/.test(before) ? `${name}Attribute` : !call && after.startsWith("<") ? `${name}<` : "";
      if (other) {
        plain.add(other);
        continue;
      }
    }
    if (language === "swift" && !owner && SWIFT_UI.test(name) && (call ? !after.startsWith(")") : /^\s*\{/.test(after) && !/(:|->)\s*$/.test(before))) continue;
    if (owner) {
      qualified.add(owner + name);
      plain.add(owner.replace(/\W+$/, "")); // Config.load() uses Config
    } else if (/[.:]/.test(code[m.index - 1] ?? "") && code[m.index - 2] !== " ") continue; // .save in a longer chain belongs to something else
    else if (/^[A-Z]/.test(name) || call) plain.add(name); // a lowercase word is often just a local variable
  }
  return { plain, qualified };
}
