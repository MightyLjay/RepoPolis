// Stops for a project that people read instead of run: a book, a guide, a list of links. And for one in a language that
// RepoPolis doesn't read, such as Lua. "You Don't Know JS" is a book in 50 documents, so its first tour shouldn't end at the readme.
import { plainFolderName } from "./city/signs.ts";
import { isForATool, isSupporting, isUnread } from "./files.ts";
import { isAnyTitle } from "./opening.ts";
import { dirOf } from "./paths.ts";
import { hasFixedJob } from "./purpose.ts";
import { translationsIn } from "./translations.ts";
import type { RepoFile, RepoMap } from "./types.ts";
import { count, isReadme, nameOfFile } from "./words.ts";

export interface Reading {
  files: RepoFile[];
  /** The same with every translation of a document. */
  all: RepoFile[];
  kind: "document" | "file";
}

/** With fewer files there's nothing to choose. */
const ENOUGH = 3;
const MOST_FOLDERS = 3;
/** Forms and settings of tools, what came with a library, and what a tool wrote. The ".vim" folder in someone's own settings is what the project is about. */
const NOT_ITS_OWN = /(^|\/)(_?vendor|node_modules|third[-_]party)\/|(^|\/)\.(github|gitlab|circleci|husky|vscode|idea|changeset|devcontainer)\/|(^|\/)\.(git(ignore|attributes|modules|keep)|editorconfig|\w+ignore|npmrc|nvmrc|mailmap|all-contributorsrc)$|(^|[/._-])generated[._-]/i;
/** Code in languages that RepoPolis doesn't read. */
const UNREAD_CODE = /\.(luau?|tf|hcl|vim|el|lisp|scm|rkt|cljs?|hs|mli?|exs?|erl|jl|r|rmd|pl|pm|tcl|coffee|zig|nim|nix|cr|d|sol|f|f90|for|asm|s|v|sv|vhdl?|pas|dpr|cob|groovy|mm?|fsx?|ps1|bat|cmd|fish|zsh|ksh|awk|scad)$/i;
/** Other things that people write, such as LaTeX, and settings like ".vimrc". */
const WRITTEN = /\.(tex|typ|org|gitignore)$|(^|\/)\.[\w-]+$/i;
const isUnreadCode = (f: RepoFile) => f.parsedBy === "none" && (f.language === "shell" || (f.language === "other" && UNREAD_CODE.test(f.path)));

/** False when "no other file uses it" could be wrong: a Lua file can be used by another one, and a document can have links to it. */
export const knowsUsers = (f: RepoFile) => f.language !== "markdown" && !isUnreadCode(f);

const linesOf = (files: RepoFile[]) => files.reduce((sum, f) => sum + f.lines, 0);

/** What someone would read in a project with hardly any code of its own. Nothing when the code is what it's about. */
export function filesToRead(map: RepoMap, code: RepoFile[]): Reading | undefined {
  const translations = translationsIn(map);
  const own = map.files.filter((f) => f.parsedBy === "none" && f.lines > 0 && !f.made && !isUnread(f) && !NOT_ITS_OWN.test(f.path) && !isForATool(f.path) && (isReadme(f) ? f.path.includes("/") : !hasFixedJob(f)));
  const inEveryLanguage = own.filter((f) => f.language === "markdown"), documents = inEveryLanguage.filter((f) => !translations.has(f.path));
  if (code.length) {
    // The header and the footer around the pages of a course say nothing about it. Nor does a script that checks its links.
    const pieces = code.filter((f) => f.language !== "html").length;
    return documents.length >= ENOUGH && inEveryLanguage.length > pieces * 5 && linesOf(inEveryLanguage) > linesOf(code) * 10 ? { files: documents, all: inEveryLanguage, kind: "document" } : undefined;
  }
  const written = own.filter((f) => (isUnreadCode(f) || (f.language === "other" && WRITTEN.test(f.path))) && !isSupporting(f.path));
  if (written.length >= ENOUGH && written.length > documents.length) return { files: written, all: written, kind: "file" };
  return documents.length >= ENOUGH ? { files: documents, all: inEveryLanguage, kind: "document" } : undefined;
}

/** The number that a part of a book or a course starts with: "ch2.md", "day-03.md", "01_intro.md". Not "17.03.md", a version. */
function placeInBook(file: RepoFile): number | undefined {
  const number = /^(?:ch|chapter|lesson|day|week|part|section|step|unit|module)?[-_. ]?0*(\d{1,3})(?!\d|\.[\dx])/i.exec(nameOfFile(file.path))?.[1];
  return number === undefined ? undefined : Number(number);
}

const titled = ({ language, about }: RepoFile) => (language === "markdown" && about && !isAnyTitle(about) ? ` It's called "${about.replaceAll('"', "'").replace(/(?<=[^.])\.$/, "")}".` : "");

const longest = (files: RepoFile[]) => files.reduce((a, b) => (b.lines > a.lines ? b : a));

/** The biggest folders, each with the file that someone would open first, and then the longest file of all. */
export function readingStops(map: RepoMap, { files, all, kind }: Reading): { file: RepoFile; title: string; caption: string }[] {
  const folders = new Map<string, RepoFile[]>();
  for (const file of files) folders.set(file.district, [...(folders.get(file.district) ?? []), file]);
  // The folder "fr" only has what the folder "en" has too. But "free-courses-fr.md" stands next to "free-courses-en.md".
  const translations = translationsIn(map), home = new Map(map.files.map((f) => [f.path, f.district])), size = new Map<string, number>();
  for (const { path, district } of all) if (home.get(translations.get(path) ?? path) === district) size.set(district, (size.get(district) ?? 0) + 1);
  const biggest = [...folders].filter(([path]) => (size.get(path) ?? 0) > 1).sort(([a], [b]) => size.get(b)! - size.get(a)!).slice(0, MOST_FOLDERS);
  const names = biggest.map(([path]) => map.districts.find((d) => d.path === path)?.label || plainFolderName(path));
  const stops = biggest.map(([path, inside], i) => {
    const readme = inside.find((f) => isReadme(f) && dirOf(f.path) === path);
    const inOrder = inside.filter((f) => placeInBook(f) !== undefined).sort((a, b) => placeInBook(a)! - placeInBook(b)! || a.path.localeCompare(b.path));
    const first = inOrder.length > 1 && placeInBook(inOrder[0])! <= 1 ? inOrder[0] : undefined;
    const file = readme ?? first ?? longest(inside);
    const why = readme ? "Its readme says what's in it." : first ? "They begin with this one." : inside.length === 1 ? "This is the original." : `This is the longest of them, with ${count(file.lines, "line")}.`;
    const number = size.get(path)!, translated = number > inside.length;
    return { file, title: names.indexOf(names[i]) === i ? names[i] : path, caption: `${translated ? "With translations, " : ""}${number.toLocaleString("en-US")} of its ${kind}s are in ${path === "(root)" ? "the top folder" : "this folder"}. ${why}${titled(file)}` };
  });
  const last = longest(files);
  return [...stops, { file: last, title: "The longest read", caption: `The longest of all these ${kind}s, with ${count(last.lines, "line")}.${titled(last)}` }];
}
