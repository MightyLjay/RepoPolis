// Finds roads between files that use each other's functions and classes without an import.
// Go, Java, Kotlin, Scala and PHP files see everything in their own folder, and C# and Ruby
// names work across the whole project. Without this, those cities would have almost no roads.
import type { FileRefs } from "./parser.ts";
import { dirOf } from "./paths.ts";
import { NAME_SCOPE, codeOnly, usedNames } from "./symbols.ts";
import type { SourceFile } from "./types.ts";

export interface ReadFile {
  source: SourceFile;
  language: string;
  refs: FileRefs;
}

/** Languages that share a folder's names with each other, e.g. Kotlin files using Java classes. */
const FAMILY: Record<string, string> = { java: "jvm", kotlin: "jvm", scala: "jvm" };
const familyOf = (language: string) => FAMILY[language] ?? language;

export class NameIndex {
  /** "go:render" or "ruby:" → name → the one file that declares it, or "" when several do. */
  private scopes = new Map<string, Map<string, string>>();

  constructor(files: ReadFile[]) {
    for (const { source, language, refs } of files) {
      const scope = NAME_SCOPE[language];
      if (!scope) continue;
      const names = this.scope(language, scope === "folder" ? dirOf(source.path) : "");
      for (const symbol of refs.symbols ?? []) {
        // Methods belong to a class, so they aren't names other files can use on their own.
        if (symbol.kind === "method" || symbol.name.length < 3 || symbol.name === "main" || symbol.name === "init") continue;
        if (symbol.in && NAME_SCOPE[language] === "folder") continue;
        const known = names.get(symbol.name);
        names.set(symbol.name, known === undefined || known === source.path ? source.path : "");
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

  /**
   * Files this file uses by name. `folders` are the folders it imports as a whole, with the
   * short name the code uses for each one ("render" in render.JSON).
   */
  filesUsedBy({ source, language }: ReadFile, folders: { dir: string; alias: string }[], external: Set<string>): { to: string; folder?: string }[] {
    const scope = NAME_SCOPE[language];
    if (!scope) return [];
    const { plain, qualified } = usedNames(language, codeOnly(language, source.content));
    const own = scope === "folder" ? dirOf(source.path) : "";
    const found: { to: string; folder?: string }[] = [];
    for (const name of plain) {
      if (external.has(name.toLowerCase())) continue; // after "require 'logger'", Logger is Ruby's own
      const to = this.find(language, own, name);
      if (to) found.push({ to });
    }
    // Ruby's Rack::Request isn't Sinatra::Request, so the module in front has to match too.
    if (language === "ruby") {
      for (const name of qualified) {
        const to = this.find(language, own, name);
        if (to) found.push({ to });
      }
    }
    for (const { dir, alias } of folders) {
      const names = this.scopes.get(`${familyOf(language)}:${dir}`);
      if (!names) continue;
      for (const [name, to] of names) {
        // Go always writes the folder's name in front. Java's `import a.b.*` uses names directly.
        const used = language === "go" ? qualified.has(`${alias}.${name}`) : plain.has(name);
        if (used && to) found.push({ to, folder: dir });
      }
    }
    // Tests and examples use the code, never the other way around, so such a match is only a shared name.
    return isTest(source.path) ? found : found.filter(({ to }) => !isTest(to));
  }
}

function isTest(path: string): boolean {
  return /(^|\/)(tests?|specs?|__tests__|benchmarks?|examples?|samples?)\//i.test(path) || /([._-](test|spec)|Tests?)\.\w+$/.test(path);
}

/** Short names Go code uses for its imported folders: `json "github.com/x/codec"` → json. */
export function goAliases(content: string): Map<string, string> {
  const aliases = new Map<string, string>();
  for (const [, alias, path] of content.matchAll(/^\s*(?:import\s+)?([\w.]+)\s+"([^"\n]+)"\s*$/gm)) aliases.set(path, alias);
  return aliases;
}
