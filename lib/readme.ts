// Where people start using a library: the first of its names in the examples of its readme.
import { isSupporting } from "./files.ts";
import type { RepoFile } from "./types.ts";
import { isInFolder, nameOfFile } from "./words.ts";

const TOP = 40_000;
/** A longer line isn't an example anyone reads, and searching it could take very long. */
const LONGEST_LINE = 300;
/** Examples that install or set up something. The ones in the project's own language come after. */
const NOT_CODE = /^(sh|bash|shell|zsh|console|terminal|powershell|ps1?|cmd|bat|xml|html|json\w*|ya?ml|toml|ini|diff|text|txt|plain\w*|mermaid|css|docker\w*|gradle)$/i;
const COMMAND = /^\s*(?:[$>%]\s|PM>|(?:dotnet|npm|npx|yarn|pnpm|bun|composer|pip3?|gem|bundle|go|brew|git|cd|curl|cargo|sudo|install-package)\s)/i;
/** Lines that only say where names come from. In C#, "using var log = new Logger()" does more than that. */
const IMPORT = /^\s*(?:(?:import|from|use|include|require(?:_once)?|package|namespace|#include|@\w*import)\b|using\s+(?:static\s+)?[\w.]+\s*(?:=.*)?;)/;

function examplesIn(readme: string): string[] {
  const lines = readme.slice(0, TOP).split(/\r?\n/), found: string[] = [];
  let fence = "", skip = false;
  for (const line of lines) {
    const mark = /^\s*(`{3,}|~{3,})\s*\{?\.?([\w+#-]*)/.exec(line);
    if (mark && (!fence || line.trim().startsWith(fence))) {
      skip = !fence && NOT_CODE.test(mark[2]);
      fence = fence ? "" : mark[1];
    } else if (fence && !skip && line.length <= LONGEST_LINE && !COMMAND.test(line) && !IMPORT.test(line)) found.push(line);
  }
  return found;
}

/**
 * The file with the first name of this project that the examples in its readme use: "src/Client.php" for
 * `$client = new \GuzzleHttp\Client();`. Only names with a capital count, because "client" can be anything.
 */
export function firstInExamples(readme: string, files: RepoFile[], project: string): string | undefined {
  const examples = examplesIn(readme);
  if (!examples.length) return undefined;
  const holders = new Map<string, Set<RepoFile>>();
  const add = (name: string, file: RepoFile) => holders.set(name, (holders.get(name) ?? new Set()).add(file));
  for (const file of files) {
    const base = nameOfFile(file.path).replace(/\.[^.]+$/, "");
    if (file.parsedBy === "none" || isSupporting(file.path) || /^(html|css|scss|less)$/.test(file.language) || base === "Package") continue;
    add(`file ${base}`, file);
    for (const s of file.symbols ?? []) add(s.name, file);
  }
  /** A name in many files says nothing. Of a few, one in the project's own folder, and then the one that most others use. */
  const holderOf = (name: string) => {
    const all = [...(holders.get(name) ?? [])];
    return all.length > 4 ? undefined : all.sort((a, b) => Number(isInFolder(project, b.path)) - Number(isInFolder(project, a.path)) || b.importedBy - a.importedBy)[0]?.path;
  };
  for (const line of examples) {
    const code = line.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""').replace(/(?:\/\/|#\s).*$/, "");
    for (const [name] of code.matchAll(/[A-Za-z_]\w{2,}/g)) {
      const path = /[A-Z]/.test(name) ? holderOf(`file ${name}`) ?? holderOf(name) : undefined;
      if (path) return path;
    }
  }
  return undefined;
}
