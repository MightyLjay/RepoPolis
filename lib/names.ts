// Finds roads between files that use each other's functions and classes without an import.
// Go, Java, Kotlin, Scala and PHP files see everything in their own folder, and C# and Ruby
// names work across the whole project. Without this, those cities would have almost no roads.
import { isSupporting } from "./files.ts";
import type { FileRefs } from "./parser.ts";
import { dirOf } from "./paths.ts";
import { platformFit, sourceSetOf } from "./source-sets.ts";
import { NAME_SCOPE, codeOnly, usedNames } from "./symbols.ts";
import type { SourceFile } from "./types.ts";
import { nameOfFile } from "./words.ts";

export interface ReadFile {
  source: SourceFile;
  language: string;
  refs: FileRefs;
}

/** A folder imported as a whole. */
export interface ImportedFolder {
  dir: string;
  alias: string;
  /** More folders of the same package, for other platforms. */
  also?: string[];
}

/** Languages that share a folder's names with each other, e.g. Kotlin files using Java classes. */
const FAMILY: Record<string, string> = { java: "jvm", kotlin: "jvm", scala: "jvm" };
const familyOf = (language: string) => FAMILY[language] ?? language;

/**
 * What a language, or Rails, brings itself. A project can add to these, for example with "module Rails" and a method in it.
 * But code that says "Rails.logger" uses Rails, and not that file.
 */
const BUILT_IN: Record<string, RegExp> = {
  ruby: /^(String|Symbol|Array|Hash|Object|Module|Class|Kernel|Integer|Float|Numeric|Range|Proc|Time|Date|DateTime|File|Dir|IO|Process|Thread|Struct|Set|Enumerable|Comparable|NilClass|Net|URI|JSON|Rails|Active(Record|Support|Model|Job|Storage)|Action(Controller|View|Mailer|Dispatch|Cable|Text))$/,
  kotlin: /^(String|Int|Long|List|Map|Set|Any|Array|Boolean)$/,
};
/** "module Devise" with a class right inside is only the wrapper around that class, in a file that isn't called devise.rb. */
const WRAPPER = /^\s*module\s+[\w:]+\s*\n(\s*(#.*)?\n)*\s*(module|class)\s/;

export class NameIndex {
  /** "go:render" or "ruby:" → name → the one file that declares it, or "" when several do. */
  private scopes = new Map<string, Map<string, string>>();
  /** Java and Kotlin: "module|package" → every folder with files of that package, like src/main and src/test. */
  private packages = new Map<string, Set<string>>();
  /** A folder's names → where each comes in its list, for folders imported as a whole. */
  private positions = new Map<Map<string, string>, Map<string, number>>();

  constructor(files: ReadFile[]) {
    for (const { source, language, refs } of files) {
      const scope = NAME_SCOPE[language];
      if (!scope) continue;
      const names = this.scope(language, scope === "folder" ? dirOf(source.path) : "");
      const set = familyOf(language) === "jvm" ? sourceSetOf(source.path) : undefined;
      if (set) {
        const key = `${set.module}|${set.inside}`;
        this.packages.set(key, (this.packages.get(key) ?? new Set()).add(dirOf(source.path)));
      }
      const lines = language === "swift" || language === "ruby" ? source.content.split("\n") : [];
      // C#'s "Repository<Order>" is another type than "Repository", so those that take a type get a name of their own.
      const generic = language === "c_sharp" ? new Set(Array.from(source.content.matchAll(/\b(?:class|interface|struct|record|delegate[ \t]+\S+)[ \t]+(\w+)</g), (m) => m[1])) : undefined;
      const isWrapper = ({ name, line }: { name: string; line: number }) =>
        language === "ruby" && WRAPPER.test(lines.slice(line - 1, line + 20).join("\n")) && nameOfFile(source.path).replace(/_|\.rb$/g, "") !== name.toLowerCase();
      for (const symbol of refs.symbols ?? []) {
        // Methods belong to a class, so they aren't names other files can use on their own.
        if (symbol.kind === "method" || symbol.name.length < 3 || symbol.name === "main" || symbol.name === "init") continue;
        if (symbol.in && (NAME_SCOPE[language] === "folder" || language === "swift")) continue;
        // An indented function on its own is really a method: the grammar couldn't read the class around it.
        if (symbol.kind === "function" && /^\s/.test(lines[symbol.line - 1] ?? "")) continue;
        for (const name of generic?.has(symbol.name) ? [symbol.name, `${symbol.name}<`] : [symbol.name]) {
          const known = names.get(name);
          const isIts = (known === undefined || known === source.path) && !BUILT_IN[language]?.test(name) && !isWrapper(symbol);
          names.set(name, isIts ? source.path : "");
        }
        if (language === "ruby" && symbol.in) {
          const full = `${symbol.in}::${symbol.name}`;
          const before = names.get(full);
          names.set(full, before === undefined || before === source.path ? source.path : "");
        }
      }
    }
  }

  private scope(language: string, dir: string): Map<string, string> {
    const key = `${familyOf(language)}:${dir}`;
    let names = this.scopes.get(key);
    if (!names) this.scopes.set(key, (names = new Map()));
    return names;
  }

  /** The file in a folder that declares a name, if exactly one does. */
  find(language: string, dir: string, name: string): string | undefined {
    return this.scopes.get(`${familyOf(language)}:${dir}`)?.get(name) || undefined;
  }

  /** Folders whose names a file sees without an import: its own, then the same package for other platforms or for tests. */
  private foldersSeenBy(path: string, language: string): string[] {
    const own = dirOf(path);
    const set = familyOf(language) === "jvm" ? sourceSetOf(path) : undefined;
    if (!set) return [own];
    const fit = (dir: string) => platformFit(set, sourceSetOf(`${dir}/x`));
    const others = [...(this.packages.get(`${set.module}|${set.inside}`) ?? [])].filter((dir) => dir !== own && fit(dir) < 9);
    return [own, ...others.sort((a, b) => fit(a) - fit(b))];
  }

  /**
   * Files this file uses by name. `folders` are the folders it imports as a whole, with the
   * short name the code uses for each one ("render" in render.JSON). `also` has more folders of the same package.
   */
  filesUsedBy({ source, language }: ReadFile, folders: ImportedFolder[], external: Set<string>): { to: string; folder?: string }[] {
    const scope = NAME_SCOPE[language];
    if (!scope) return [];
    const { plain, qualified } = usedNames(language, codeOnly(language, source.content));
    const seen = scope === "folder" ? this.foldersSeenBy(source.path, language) : [""];
    const found: { to: string; folder?: string }[] = [];
    const imported = scope === "folder" && language !== "go" ? importedNames(source.content) : NONE;
    for (const name of plain) {
      if (external.has(name.toLowerCase())) continue; // after "require 'logger'", Logger is Ruby's own
      if (imported.has(name)) continue; // after "import android.os.Handler", Handler isn't the one in this folder
      const to = seen.map((dir) => this.find(language, dir, name)).find(Boolean);
      if (to) found.push({ to });
    }
    // Ruby's Rack::Request isn't Sinatra::Request, so the module in front has to match too.
    if (language === "ruby") {
      for (const name of qualified) {
        const to = this.find(language, "", name);
        if (to) found.push({ to });
      }
    }
    let byOwner: Map<string, Set<string>> | undefined;
    for (const { dir, alias, also = [] } of folders) {
      const places = [dir, ...also].map((place) => this.scopes.get(`${familyOf(language)}:${place}`)).filter((names) => names !== undefined);
      // Go always writes the folder's name in front. Java's `import a.b.*` uses names directly.
      const wanted = language === "go" ? ((byOwner ??= namesByOwner(qualified)).get(alias) ?? NONE) : plain;
      for (const to of this.usedFrom(places, wanted)) found.push({ to, folder: dir });
    }
    // Tests and examples use the code, never the other way around, so such a match is only a shared name.
    return isBeside(source.path) ? found : found.filter(({ to }) => !isBeside(to));
  }

  /**
   * The file behind each name `wanted` that an imported folder declares, in the order the folder declares them.
   * `places` are the folder and its copies for other platforms, best first: the first one that knows a name wins.
   * It goes through whichever list is shorter, the names wanted or the names declared, because a big folder
   * declares thousands of names and a file uses a few of them.
   */
  private usedFrom(places: Map<string, string>[], wanted: ReadonlySet<string>): string[] {
    const declared = places.reduce((n, names) => n + names.size, 0);
    if (declared <= wanted.size) {
      const seen = new Set<string>();
      const files: string[] = [];
      for (const names of places) {
        for (const [name, to] of names) {
          if (!to || !wanted.has(name) || seen.has(name)) continue; // "" means several files declare it
          seen.add(name);
          files.push(to);
        }
      }
      return files;
    }
    const hits: { to: string; place: number; at: number }[] = [];
    for (const name of wanted) {
      const place = places.findIndex((names) => names.get(name));
      if (place >= 0) hits.push({ to: places[place].get(name)!, place, at: this.positionIn(places[place], name) });
    }
    return hits.sort((a, b) => a.place - b.place || a.at - b.at).map(({ to }) => to);
  }

  /** Where a name comes in its folder's list. Worked out once per folder, and only for folders that are imported. */
  private positionIn(names: Map<string, string>, name: string): number {
    let positions = this.positions.get(names);
    if (!positions) this.positions.set(names, (positions = new Map([...names.keys()].map((key, i) => [key, i]))));
    return positions.get(name)!;
  }
}

const NONE: ReadonlySet<string> = new Set();

/** The names that a Java, Kotlin, Scala or PHP file brings in one by one: "import a.b.Card", "use App\Card as Paper;" → Card, Paper. */
function importedNames(content: string): ReadonlySet<string> {
  const lines = content.matchAll(/^[ \t]*(?:import|use)[ \t]+(?:(?:static|function|const)[ \t]+)?\\?\w[\w.\\]*[.\\](\w+)(?![\w.\\])(?:[ \t]+as[ \t]+(\w+))?/gm);
  return new Set(Array.from(lines, ([, name, alias]) => alias ?? name));
}

/** Go's "render.JSON" and "render.XML" → render: JSON, XML. */
function namesByOwner(qualified: Set<string>): Map<string, Set<string>> {
  const byOwner = new Map<string, Set<string>>();
  for (const full of qualified) {
    const dot = full.indexOf(".");
    if (dot <= 0) continue;
    const owner = full.slice(0, dot);
    byOwner.set(owner, (byOwner.get(owner) ?? new Set()).add(full.slice(dot + 1)));
  }
  return byOwner;
}

const isBeside = (path: string) => isSupporting(path) || /Tests?\.\w+$/.test(path);

/** Short names Go code uses for its imported folders: `json "github.com/x/codec"` → json. */
export function goAliases(content: string): Map<string, string> {
  const aliases = new Map<string, string>();
  for (const [, alias, path] of content.matchAll(/^[ \t]*(?:import[ \t]+)?(?!import\b)([\w.]+)[ \t]+"([^"\n]+)"/gm)) aliases.set(path, alias);
  return aliases;
}
