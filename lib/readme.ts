// Where people start with a project, by its readme: the first name that the examples of a library use, and the file that a command runs.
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
    if (file.parsedBy === "none" || isSupporting(file.path) || /\.d\.[cm]?ts$/.test(file.path) || /^(html|css|scss|less)$/.test(file.language) || base === "Package") continue;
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

/** "python3 -u src/train.py", "streamlit run app.py" and "node server.js". Of "python -m shop.cart" and "uvicorn shop.main:app" it gives the module. */
const RUNS = /(?:^|[\s`$>(=!]|[\\/](?:bin|scripts)[\\/])(?:(?:python[\d.]{0,4}(?:\.exe)?|py|(?:uv|streamlit|chainlit|flet) run|fastapi (?:dev|run)|node|nodemon|ruby|php|bun|deno run|ts-node|tsx)\s+(?:-(?!m\b)[\w-]{1,30}\s+){0,5}([\w./\\-]{1,200}\.[a-z]{2,4})(?![\w./\\-])|python[\d.]{0,4}(?:\.exe)?\s+-m\s+(?!(?:uvicorn|gunicorn|hypercorn|streamlit|chainlit|flet|fastapi)\s)([\w.]{1,200})|(?:uvicorn|gunicorn|hypercorn)\s+([\w.]{1,200}):\w)/gi;

/** What comes with a project to work on it, such as "node loadtest/run.mjs". */
const TOOLS = /(^|\/)(scripts?|tools?|load[-_]?tests?|bench(marks?)?)\/|(^|\/)setup\.py$/i;
/** The file of the project that the readme tells people to run. When it names several, the one it runs most often, and of those the first. */
export function runInReadme(readme: string, folder: string, files: RepoFile[]): string | undefined {
  const code = files.filter((f) => f.parsedBy !== "none" && !isSupporting(f.path) && !TOOLS.test(f.path)), byPath = new Set(code.map((f) => f.path));
  const find = (path: string): string | undefined => {
    if (byPath.has(folder + path)) return folder + path;
    if (byPath.has(path)) return path;
    // Many a readme says "cd src" first.
    const ends = code.filter((f) => f.path.endsWith(`/${path}`));
    return ends.length === 1 ? ends[0].path : undefined;
  };
  const times = new Map<string, number>();
  for (const line of readme.slice(0, TOP).split(/\r?\n/)) {
    if (line.length > LONGEST_LINE) continue;
    for (const [, file, ...modules] of line.matchAll(RUNS)) {
      const called = modules.find(Boolean)?.replaceAll(".", "/");
      const path = file ? find(file.replaceAll("\\", "/").replace(/^\.\//, "")) : find(`${called}.py`) ?? find(`${called}/__main__.py`);
      if (path) times.set(path, (times.get(path) ?? 0) + 1);
    }
  }
  return [...times].sort((a, b) => b[1] - a[1])[0]?.[0];
}
