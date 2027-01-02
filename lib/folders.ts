// Decides which folders of a project we read. Tools put finished copies and other people's code next to
// the code someone wrote, in folders with ordinary names: "build" can hold what a tool made, or the
// project's own code for building things. What's around a folder and inside it tells which one it is.
import { isCopiedLibrary } from "./copied-libraries.ts";
import { isUnityNote } from "./games.ts";
import { LIMITS, canBeLinked, groupOf, isAboutSkills, isInstalledSkill, isOnlyABuild, mediaKind, mostTelling, skipsFile, type LeftOut } from "./files.ts";
import { dirOf, joinPath, nameOf } from "./paths.ts";
import { holdsReferencePages } from "./reference-pages.ts";

/** Read the files, remember only their names (a page may link to them), or stay out. */
export type FolderRule = "read" | "names" | "never";

/** Always made by tools, and full of files that say nothing about the project. */
const TOOLS = new Set([
  "node_modules", ".git", ".next", ".nuxt", ".svelte-kit", "__pycache__", ".venv", "venv", ".gradle", ".idea", ".vscode",
  "Pods", ".dart_tool", ".turbo", ".cache", "storybook-static", ".tox", ".mypy_cache", ".pytest_cache", ".terraform", ".parcel-cache",
  ".vs", ".godot", ".import", ".worktrees",
]);
/** A folder with one of these files is where a project starts. Its tools put their results next to it. */
const MANIFEST = /^(package\.json|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|build\.sbt|composer\.json|pyproject\.toml|setup\.py|pubspec\.yaml|Podfile|.+\.(csproj|vbproj|fsproj|sln|xcodeproj))$/;
/** In an online shop, "app/vendor" is about the people who sell something. Anywhere else it's copied code. */
const OWN_VENDOR = /(^|\/)(app|apps|pages|routes|features|modules|screens)$/;

/** Libraries that people copied into their sites before PHP had a tool to fetch them. Not at the top: there it's the library's own project. */
const COPIED_FOR_PHP = /^(zend|phpexcel|phpmailer|dompdf|tcpdf|m?pdf\d{0,3}|fpdf\d{0,3}|phpqrcode|htmlpurifier)([-_.](master|main|lib|v?\d[\d.]{0,10}))?$/i;

type Names = ReadonlySet<string>;

export interface Surroundings {
  /** The folder it's in. "" is the top of the project. */
  parent: string;
  /** Names of the files and folders next to it. */
  beside: Names;
  /** Names of the files and folders in it. */
  inside: Names;
  /** Names of the files and folders in any other folder of the project. */
  namesIn?: (folder: string) => Names | undefined;
}

export interface Project {
  /** True for a GitHub repo. Someone put every file there on purpose, where a folder on a computer also holds what tools made. */
  committed: boolean;
  /** True when a finished website is all there is, so "dist" counts as the project itself. */
  built?: boolean;
  /** True when a collection of instructions for coding tools is all there is, so ".agents/skills" counts as the project itself. */
  aboutSkills?: boolean;
}

export function folderRule(name: string, { parent, beside, inside, namesIn }: Surroundings, { committed, built }: Project): FolderRule {
  if (TOOLS.has(name)) return "never";
  const besideA = (file: RegExp) => [...beside].some((n) => file.test(n));
  const has = (...names: string[]) => names.some((n) => inside.has(n));
  switch (name) {
    case "env": // Python's installed packages, or code about environments
      return has("pyvenv.cfg") || (has("bin", "Scripts") && has("lib", "Lib")) ? "never" : "read";
    case "target":
      return besideA(/^(Cargo\.toml|pom\.xml|build\.sbt)$/) ? "never" : "read";
    case "coverage": // a report about tests
      return has("lcov.info", "lcov-report", "coverage-final.json", "clover.xml", "coverage.xml") ? "never" : "read";
    case "bin":
    case "obj":
      return besideA(/\.(cs|vb|fs)proj$/) ? "never" : "read";
    case "Library":
    case "Temp":
    case "Logs":
    case "UserSettings": // what Unity keeps for itself, next to a game
      return beside.has("ProjectSettings") ? "never" : "read";
    case "worktrees": // whole copies of the project, in which a coding tool does its work
      return /(^|\/)\.[^/]+$/.test(parent) ? "never" : "read";
    case "test-results": // pictures that Playwright took while it tested
      return has(".last-run.json") ? "never" : "read";
    case "playwright-report":
      return has("index.html") ? "never" : "read";
    case "dist":
      return !built && (!parent || besideA(MANIFEST)) ? "names" : "read";
    case "build":
    case "out":
      if (built || (parent && !besideA(MANIFEST))) return "read";
      // In a repo, "build" mostly holds the scripts that do the building. Not when it has a home page.
      return committed && !has("index.html") ? "read" : "names";
    case "system": // CodeIgniter itself, next to a site made with it
      return (has("CodeIgniter.php") || ["core", "database", "helpers", "libraries"].every((n) => inside.has(n))) && isMadeWithCodeIgniter(parent, namesIn) ? "names" : "read";
    case "user_guide":
      return beside.has("system") && isMadeWithCodeIgniter(parent, namesIn) ? "names" : "read";
    case "third_party":
      return OWN_VENDOR.test(parent) || /(^|\/)application$/.test(parent) ? "names" : "read";
    case "bower_components":
    case "Godeps": // what "vendor" was called in Go before 2016
      return "names";
    case "vendor":
      return OWN_VENDOR.test(parent) ? "read" : "names";
    default:
      return (parent && COPIED_FOR_PHP.test(name)) || isCopiedLibrary(name, parent, inside) || (!built && holdsReferencePages(inside)) ? "names" : "read";
  }
}

/** True when somebody wrote controllers here. CodeIgniter's own project only has the ones that every new site begins with. */
function isMadeWithCodeIgniter(site: string, namesIn: Surroundings["namesIn"]): boolean {
  const within = (folder: string) => [...(namesIn?.(joinPath(site, folder)) ?? [])];
  return within("application").includes("modules") || [...within("application/controllers"), ...within("app/Controllers")].some((name) => !/^(welcome\.php|home\.php|basecontroller\.php|index\.html|\..*)$/i.test(name));
}

/** A folder takes over the rule of the one around it, unless its own is stricter. */
const stricter = (above: FolderRule, own: FolderRule): FolderRule => (above === "never" || own === "never" ? "never" : above === "names" ? "names" : own);

/** The rule for every folder, worked out from the list of all files. */
function rulesFor(paths: string[], project: Project): (folder: string) => FolderRule {
  const names = new Map<string, Set<string>>();
  for (let path of paths) {
    for (;;) {
      const folder = dirOf(path);
      const known = names.get(folder);
      if (known) known.add(nameOf(path));
      else names.set(folder, new Set([nameOf(path)]));
      if (known || !folder) break; // the folders above already know this one
      path = folder;
    }
  }
  const rules = new Map<string, FolderRule>([["", "read"]]);
  const ruleOf = (folder: string): FolderRule => {
    const known = rules.get(folder);
    if (known) return known;
    const parent = dirOf(folder);
    const rule = stricter(ruleOf(parent), folderRule(nameOf(folder), { parent, beside: names.get(parent)!, inside: names.get(folder)!, namesIn: (folder) => names.get(folder) }, project));
    rules.set(folder, rule);
    return rule;
  };
  return ruleOf;
}

/** True for a path through more folders than any real project has. Made to slow us down. */
const tooDeep = (path: string) => path.split("/", LIMITS.maxDeep + 2).length > LIMITS.maxDeep + 1;

export interface Found {
  path: string;
  size: number;
  /** True when we looked inside and it isn't text. */
  binary?: boolean;
  /** True for a file that only counts by its name. `walk` knows that from everything in a folder, also from what it didn't open. */
  byName?: boolean;
}

export interface Chosen<T> {
  /** What goes on the map. */
  files: T[];
  skipped: number;
  /** How many of the skipped files are only missing because the project is so big. */
  tooMany: number;
  leftOut: LeftOut[];
}

/** Picks the files for the map, out of everything in a project. Every way to open a project uses this. */
export function chooseFiles<T extends Found>(found: T[], committed: boolean): Chosen<T> {
  const chosen = choose(found, { committed });
  if (isOnlyABuild(chosen.files, chosen.leftOut)) return choose(found, { committed, built: true, aboutSkills: true });
  return isAboutSkills(chosen.files, found) ? choose(found, { committed, aboutSkills: true }) : chosen;
}

function choose<T extends Found>(found: T[], project: Project): Chosen<T> {
  const usable = found.filter((f) => !tooDeep(f.path));
  const ruleOf = rulesFor(usable.map((f) => f.path), project);
  const readable: T[] = [];
  const leftOut: LeftOut[] = [];
  for (const file of usable) {
    const rule = file.byName && !project.built ? "names" : isInstalledSkill(file.path) && !project.aboutSkills ? "never" : ruleOf(dirOf(file.path));
    if (rule === "read" && !file.binary && !skipsFile(file.path, file.size)) readable.push(file);
    else if (rule !== "never" && canBeLinked(file.path) && leftOut.length < LIMITS.maxLeftOut) leftOut.push({ path: file.path, size: file.size });
  }
  const files = mostTelling(readable);
  return { files, skipped: found.length - files.length, tooMany: readable.length - files.length, leftOut };
}

/** A folder on someone's computer: picked, dropped on the page, or opened from the terminal. */
export interface Folder<F> {
  /** Everything in it. Files are opened later, because a browser takes its time for each one. */
  list(): Promise<{ name: string; folder?: Folder<F>; open?: () => Promise<F> }[]>;
}

/** Some files can't be opened: locked, a link to nowhere, or deleted a moment ago. The rest of the folder still can. */
const orNull = <T>(opening: Promise<T>): Promise<T | null> => opening.catch(() => null);

/** A file found in a folder and not opened yet. */
interface Waiting<F> {
  path: string;
  open: () => Promise<F>;
  /** From groupOf: the project's own files first. */
  group: number;
  /** 0 for the first file listed in its folder, 1 for the next. */
  place: number;
  /** Where it came in the whole listing. */
  order: number;
}

/** The order a repo's files are kept in, when their sizes aren't known yet: a few from every folder at a time. */
const mostTellingFirst = <F>(a: Waiting<F>, b: Waiting<F>) => a.group - b.group || a.place - b.place || a.order - b.order;

/** Files of one kind waiting to be opened, best first, with some to spare in case one can't be opened. */
class Pool<F> {
  private files: Waiting<F>[] = [];
  /** How many came in, kept or not. */
  added = 0;

  add(file: Waiting<F>) {
    this.added++;
    this.files.push(file);
    // A folder of a million files mustn't keep a million waiting in memory.
    if (this.files.length >= 2 * LIMITS.maxFound) this.files = this.best().slice(0, 1.5 * LIMITS.maxFound);
  }

  best(): Waiting<F>[] {
    return this.files.sort(mostTellingFirst);
  }
}

/**
 * Finds the files in a folder, without going into the ones made by tools. In a folder like "vendor", which can
 * hold 20,000 files, it opens only the kinds a page can link to.
 *
 * Asking the browser for each file takes time, so at most LIMITS.maxFound are opened. When there are more, they're
 * shared out the way a repo's map is (mostTelling), not given to the first ones listed: files a page may link to
 * keep their names as before (up to LIMITS.maxLeftOut), pictures and other media get up to their own limit, and
 * code gets the rest, the files that say the most first. Media get what's left after that.
 *
 * `notes` are the small files that Unity writes next to every file of a game. They stay closed until someone needs them.
 */
export async function walk<F extends { size: number }>(root: Folder<F>): Promise<{ found: (Found & { file: F })[]; unopened: number; tooMany: number; notes: Map<string, () => Promise<F>> }> {
  const code = new Pool<F>();
  const media = new Pool<F>();
  /** Files we only remember by name, in case a page links to them. */
  const byName: Waiting<F>[] = [];
  const notes = new Map<string, () => Promise<F>>();
  let listed = 0;
  let unopened = 0;

  const visit = async (entries: Awaited<ReturnType<Folder<F>["list"]>>, at: string, rule: FolderRule): Promise<void> => {
    const beside = new Set(entries.map((e) => e.name));
    const places = { code: 0, media: 0 };
    for (const { name, folder, open } of entries) {
      const path = at ? `${at}/${name}` : name;
      if (folder) {
        if (TOOLS.has(name) || tooDeep(path)) continue;
        const entriesInside = await orNull(folder.list());
        if (!entriesInside) continue;
        const own = folderRule(name, { parent: at, beside, inside: new Set(entriesInside.map((e) => e.name)) }, { committed: false });
        if (own !== "never") await visit(entriesInside, path, stricter(rule, own));
        continue;
      }
      if (isUnityNote(path) && notes.size < LIMITS.maxFound) notes.set(path, open!);
      const waiting = { path, open: open!, group: groupOf(path), order: listed++ };
      if (rule === "read" && mediaKind(path)) media.add({ ...waiting, place: places.media++ });
      else if (rule === "read" && !skipsFile(path, 0)) code.add({ ...waiting, place: places.code++ });
      // A lockfile or a .pyc is never read, and a page can't link to it, so it isn't opened at all.
      else if (canBeLinked(path) && byName.length < LIMITS.maxLeftOut) byName.push({ ...waiting, place: 0 });
      else unopened++;
    }
  };
  await visit(await root.list(), "", "read");

  const opened: { order: number; found: Found & { file: F } }[] = [];
  /** Opens files from `from` on, until `enough` of them have opened. A file that can't be opened gives its place to the next. */
  const openSome = async (files: Waiting<F>[], from: number, enough: number, byName?: true): Promise<number> => {
    let i = from;
    for (let count = 0; i < files.length && count < enough; i++) {
      const file = await orNull(files[i].open());
      if (!file) unopened++;
      else {
        opened.push({ order: files[i].order, found: { path: files[i].path, size: file.size, file, ...(byName && { byName }) } });
        count++;
      }
    }
    return i;
  };
  const room = () => LIMITS.maxFound - opened.length;
  await openSome(byName, 0, room(), true);
  const bestMedia = media.best();
  let mediaTried = await openSome(bestMedia, 0, Math.min(LIMITS.maxMediaFiles, room()));
  const codeTried = await openSome(code.best(), 0, room());
  mediaTried = await openSome(bestMedia, mediaTried, room());

  const found = opened.sort((a, b) => a.order - b.order).map((file) => file.found);
  return { found, unopened, notes, tooMany: code.added - codeTried + (media.added - mediaTried) };
}

/** True when a path goes through a folder that we may have left out, so a missing file there proves nothing. */
export const mayBeLeftOut = (path: string) =>
  isInstalledSkill(path) || dirOf(path).split("/").some((part) => TOOLS.has(part) || /^(env|target|coverage|bin|obj|dist|build|out|vendor|bower_components|Godeps|worktrees|test-results|playwright-report)$/.test(part)) || (!mediaKind(path) && skipsFile(path, 0));
