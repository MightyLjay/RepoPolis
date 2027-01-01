// Finds where a project starts: the file that opens all the others, by the rules of its language or toolkit, or by its name.
import { isFrame } from "./file-routes.ts";
import { besideTheCode, isSupporting, isTest, isUnread, pageRole } from "./files.ts";
import { dirOf } from "./paths.ts";
import { isProgram, isSketch, OPENS_AN_APP } from "./purpose.ts";
import type { RepoFile, RepoMap } from "./types.ts";
import { count, isInFolder, nameOfFile } from "./words.ts";

export interface FrontDoor { file: RepoFile; why: string; /** True when it's only a place to begin. */ isGuess?: boolean }

const FIRST_NAMES = /^(main|index|app|server|cli|__main__|manage|program|lib|mod|start|run)(\.[^.]+)?$|^(page|layout)\.[jt]sx?$/i; // "page.tsx" opens a Next.js app, "page.html" is just a page
/** "config/app.php" has the settings of the app, and "config/mail.php" those for its emails. Neither does the work. */
export const IN_CONFIG = /(^|\/)config\/[^/]+$/i;
/** "mocks/index.js" starts a pretend server, for trying things out without the real one. */
const STANDS_IN = /(^|\/)(__)?(mocks?|msw|fakes?)(__)?\//i;
/** In Next.js, "src/app/(app)/progress/page.tsx" opens only its own address. A folder in round brackets isn't in the address, and "[locale]" is the language. */
const IN_NEXT = /^((?:.*\/)?app\/)(.+\/)?(page|layout)\.[jt]sx?$/;
const isHome = (folders = "") => /^(\([^/]+\)\/|\[+(locale|lang|lng)\]+\/)*$/.test(folders);
/** The page "/" of the same site. */
function homeInNext(file: RepoFile, code: RepoFile[]): RepoFile {
  const [, app, folders] = IN_NEXT.exec(file.path) ?? [];
  return (!isHome(folders) && code.find((f) => { const [, its, inside, kind] = IN_NEXT.exec(f.path) ?? []; return its === app && kind === "page" && isHome(inside); })) || file;
}
/** Where every visit to a site starts, by the rules of Ruby on Rails, of CodeIgniter, and of Laravel and Symfony. No other name comes before these. */
const ADDRESSES = "This file says which code answers which address, so every visit to the site starts here.";
const FIRST_OF_A_SITE = new Map([
  ["config/routes.rb", ADDRESSES],
  ["public/index.php", "The web server opens this file first, for every visit to the site."],
]);
export const CODEIGNITER_ROUTES = /(^|\/)(application\/config\/routes|app\/Config\/Routes)\.php$/;
export const WITH_CODEIGNITER = /(^|\/)((application\/config|app\/Config)\/\w+|(errors|public)\/.+|index|welcome_message)\.php$/;
const AROUND_EVERY_PAGE = "This file goes around every page, so you see it wherever you are.";
const IN_README = "It's the first file that the examples in the readme use, so that's where people start with this project.";
const RUNS_FIRST = "The program starts here: this file holds main, which runs first.";
const SAYS_SO_ITSELF = "The program starts here: this file says itself what to do when you run it.";
/** Why the program starts in this file. */
const whyFirst = (file: RepoFile) => (file.language === "visual_basic" && file.starts ? "The program opens this window first, as its settings say." : file.starts ? SAYS_SO_ITSELF : RUNS_FIRST);
export const isStyle = (f: RepoFile) => /^(css|scss|sass|less)$/.test(f.language);

/** A page in "templates" is one that code fills in. So the code is where a site starts, and not its "templates/index.html". */
const isTemplate = (f: RepoFile) => (["html", "pug"].includes(f.language) || /\.(blade\.php|phtml)$|(^|\/)[Vv]iews\/.+\.php$/.test(f.path)) && (/(^|\/)(templates|[Vv]iews)\/|\.(cshtml|vbhtml|razor)$/.test(f.path) || !!pageRole(f.path));

/** The layout that goes around every page of a site made with Jekyll, Hugo, Eleventy, Hexo or Shopify. */
const AROUND_ALL = /^(_layouts\/(default|base)|layouts\/(_default\/)?baseof|_includes\/(layouts\/)?(base|default|layout)|layout\/(layout|theme))\.\w+$/;
/** Where the site itself starts, when it has no first page of its own: a blog often writes that one as a document. */
function layoutOfAll(code: RepoFile[]): RepoFile | undefined {
  const pages = code.filter((f) => f.language === "html" || f.language === "pug");
  if (pages.length * 3 < code.length || pages.some((f) => !pageRole(f.path) && /^((content|src)\/)?index\.\w+$/.test(f.path))) return undefined;
  return pages.filter((f) => AROUND_ALL.test(f.path)).sort((a, b) => a.path.localeCompare(b.path))[0];
}

/** What goes around every page of a site made with Remix, or of an app made with Expo. A project with several of those, or with an "index.html", starts somewhere else. */
const frameOf = (code: RepoFile[]): RepoFile | undefined => {
  if (code.some((f) => nameOfFile(f.path) === "index.html")) return undefined;
  const frames = code.filter(isFrame);
  return frames.length === 1 ? frames[0] : undefined;
};

/**
 * The "urls.py" of a Django site. Each of its apps can have one too, but the first one is named in the settings, or lies next
 * to them in a folder beside "manage.py". Not in a course with a site for every chapter, and not when the site's pages are a project of their own.
 */
function addressesOfDjango(map: RepoMap, code: RepoFile[]): RepoFile | undefined {
  const inFolder = (name: string) => map.files.filter((f) => nameOfFile(f.path) === name).map((f) => f.path.slice(0, -name.length));
  const sites = code.filter((f) => nameOfFile(f.path) === "manage.py").map((f) => f.path.slice(0, -"manage.py".length));
  if (sites.length !== 1 || inFolder("package.json").some((folder) => !folder.startsWith(sites[0]) || /^[^/]+\/$/.test(folder.slice(sites[0].length)))) return undefined;
  const named = map.edges.find((e) => e.from.startsWith(sites[0]) && /(^|\/)settings(\.py|\/\w+\.py)$/.test(e.from) && /(^|\/)urls(\.py|\/\w+\.py)$/.test(e.to))?.to;
  if (named) return code.find((f) => f.path === named);
  const settings = new Set(map.files.map((f) => /^(.*\/)settings(\.py$|\/)/.exec(f.path)?.[1]));
  return code.find((f) => f.path.startsWith(sites[0]) && /^\w+\/urls\.py$/.test(f.path.slice(sites[0].length)) && settings.has(f.path.slice(0, -"urls.py".length)));
}

export const depth = (f: RepoFile) => f.path.split("/").length;
/** In "packages/zod", in "packages/babel-core", or in "packages/next" when the project is called "next.js". */
const isInOwn = (f: RepoFile, { repo: { name } }: RepoMap) => [name, `${name}-core`, name.replace(/\.js$/i, "")].some((own) => isInFolder(own, f.path));
/** The readme of the whole project, or the one that's right in the project's own package. Deeper, it's about a small part. */
export const isOwnReadme = (f: RepoFile, map: RepoMap) => depth(f) === 1 || isInOwn({ ...f, path: f.path.split("/").slice(-2).join("/") }, map);

/** A course has the same file in every chapter: "ch01-setup/manage.py", "ch02-pages/manage.py", and on. It starts at the first. */
function inFirstChapter(door: RepoFile, code: RepoFile[]): RepoFile {
  const chapter = (path: string) => /^([a-z]*)[-_ ]?(\d+)[^/]*(\/.+)$/i.exec(path);
  const own = chapter(door.path);
  if (!own || /^v(ersion)?$/i.test(own[1])) return door; // "v1", "v2" and "v3" aren't chapters
  const same = code.flatMap((file) => {
    const other = chapter(file.path);
    return other && other[1] === own[1] && other[3] === own[3] ? [{ file, number: Number(other[2]) }] : [];
  });
  return same.length < 3 ? door : same.reduce((a, b) => (b.number < a.number ? b : a)).file;
}

/**
 * The door that other people's code comes in by, when it's another one than `door`. Tailwind's upgrade tool uses Tailwind
 * and has code of its own too, so it leads further than Tailwind itself, but no test or example starts there. An app has
 * no examples. Its tests can use "app.ts" more than "server.ts", so what `door` opens in its own package doesn't count.
 */
function doorForOthers(map: RepoMap, door: RepoFile, doors: RepoFile[], isBeside: (path: string) => boolean): RepoFile | undefined {
  const users = new Map([door, ...doors].map((f) => [f.path, { examples: 0, tests: 0, code: 0 }]));
  const opened = new Set<string>();
  const packageOf = (path: string) => /^(?:.*?\/)?(?=(?:src|lib|source)\/|[^/]+$)/.exec(path)?.[0];
  for (const e of map.edges) {
    const by = users.get(e.to);
    if (!by || e.asks || e.from === e.to) continue;
    by[isTest(e.from) ? "tests" : isBeside(e.from) ? "examples" : "code"]++;
    if (e.from === door.path && packageOf(e.from) === packageOf(e.to)) opened.add(e.to);
  }
  const of = (f: RepoFile) => users.get(f.path)!;
  const best = doors
    .filter((f) => of(f).examples >= 3 || (of(f).tests >= 3 && of(f).tests > of(f).code && depth(f) <= depth(door) && !opened.has(f.path)))
    .sort((a, b) => Number(isInOwn(b, map)) - Number(isInOwn(a, map)) || of(b).examples - of(a).examples || of(b).tests - of(a).tests)[0];
  if (!best || best === door || (isInOwn(door, map) && !isInOwn(best, map))) return undefined;
  // Of two doors that examples use, the one with the project's own name or closest to the top is the main one. tRPC has a package for
  // the server, one for the browser and one for each toolkit, all at the same height. Most examples and tests take in the one for the server.
  const all = (f: RepoFile) => of(f).examples + of(f).tests, isClear = depth(door) === depth(best) && of(best).examples > of(door).examples && all(best) > all(door) * 2;
  if (of(door).examples >= 3 && isInOwn(door, map) === isInOwn(best, map) && depth(door) <= depth(best) && !isClear) return undefined;
  return all(best) > all(door) ? best : undefined;
}

/**
 * In a site in plain PHP the web server opens the "index.php" nearest to the top. When two are as near, neither is the first.
 * A collection of projects can have a small site in one of its folders, but it doesn't start there.
 */
function firstPageInPhp(allCode: RepoFile[]): RepoFile | undefined {
  const work = allCode.filter((f) => !isStyle(f) && !/^(javascript|html)$/.test(f.language)), site = work.filter((f) => f.web);
  if (site.length < 3 || site.length * 2 < work.length) return undefined;
  const depth = (f: RepoFile) => f.path.split("/").length;
  const [first, second] = allCode.filter((f) => /(^|\/)index\.php$/i.test(f.path)).sort((a, b) => depth(a) - depth(b));
  return first && !(second && depth(second) === depth(first)) ? first : undefined;
}

/**
 * The file a project most likely starts with, and why we think so. From a real front door you can walk to much of the
 * project, which leaves out the "run.js" of a small helper. Of the files that lead that far, the one closest to the top
 * wins: "src/index.ts" is the door of the project, "src/jsx/index.ts" only that of one of its folders. When two are as
 * close and one opens the other, the walk starts at the one that opens: "public/index.php" before "bootstrap/app.php".
 * A project with many packages starts in the one with its own name: "packages/formik", and not "packages/formik-native".
 * A library often has no such file. Then it's the first one that the examples in its readme use. A program in a language
 * like Java or C can have any name, but it always starts with "main". With `isIn`, it looks for the door of only a part.
 */
export function frontDoor(map: RepoMap, isIn: (file: RepoFile) => boolean = () => true): FrontDoor | null {
  const isBeside = besideTheCode(map), allCode = map.files.filter((f) => isCode(f) && !isBeside(f.path) && isIn(f)), leaving = new Map<string, number>();
  for (const e of map.edges) leaving.set(e.from, (leaving.get(e.from) ?? 0) + 1);
  const site = allCode.find((f) => CODEIGNITER_ROUTES.test(f.path)) ?? allCode.find((f) => FIRST_OF_A_SITE.has(f.path));
  if (site) return { file: site, why: FIRST_OF_A_SITE.get(site.path) ?? ADDRESSES };
  const visited = firstPageInPhp(allCode);
  if (visited) return { file: visited, why: visited.web?.is === "page" ? "The first page visitors see." : "Visitors of the site come in here." };
  if (map.files.some((f) => /^nuxt\.config\.\w+$/.test(f.path))) {
    const find = (path: string) => allCode.find((f) => f.path === `app/${path}` || f.path === path);
    const app = find("app.vue"), page = find("pages/index.vue");
    if (app) return { file: app, why: "Nuxt opens this file first and puts every page of the site inside it." };
    if (page) return { file: page, why: "The first page people see." };
  }
  const around = layoutOfAll(allCode);
  if (around) return { file: around, why: "This layout goes around the pages of the site, so you see it wherever you are." };
  const frame = frameOf(allCode);
  if (frame) return { file: frame, why: AROUND_EVERY_PAGE };
  const addresses = addressesOfDjango(map, allCode);
  if (addresses) return { file: addresses, why: ADDRESSES };
  const stem = (f: RepoFile) => nameOfFile(f.path).replace(/\.[^.]+$/, "");
  const roads = (f: RepoFile) => leaving.get(f.path) ?? 0;
  const isFirst = (f: RepoFile) => FIRST_NAMES.test(nameOfFile(f.path)) || OPENS_AN_APP.test(nameOfFile(f.path)) || isSketch(f);
  const project = map.repo.name.toLowerCase();
  const isNamesake = (f: RepoFile) => nameOfFile(f.path).toLowerCase() === project; // "normalize.css" in the project normalize.css
  // Nothing else starts with a style sheet, unless there's only that.
  const opens = allCode.filter((f) => (!isStyle(f) && !isTemplate(f)) || isNamesake(f));
  const code = allCode.every((f) => isStyle(f) || isTemplate(f)) ? allCode : opens;
  const next = new Map<string, string[]>();
  for (const e of map.edges) {
    if (e.asks) continue; // the site doesn't start the server
    if (!next.has(e.from)) next.set(e.from, []);
    next.get(e.from)!.push(e.to);
  }
  const reach = (from: RepoFile) => {
    const seen = new Set([from.path]);
    for (const path of seen) next.get(path)?.forEach((to) => seen.add(to)); // a Set also walks through what's added on the way
    return seen.size;
  };
  const plain = project.replace(/[-.](js|ts|py|go|rs|rb|php|net|swift)$/, ""); // "Immutable.js" in the project immutable-js
  const first = (files: RepoFile[]): RepoFile | undefined => {
    // A huge project has thousands of files called "index". Its front door isn't one of the deepest.
    const some = files.sort((a, b) => depth(a) - depth(b) || roads(b) - roads(a)).slice(0, 80).map((file) => ({ file, far: reach(file) }));
    const furthest = Math.max(...some.map((s) => s.far));
    const doors = some.filter((s) => s.far >= furthest / 2).map((s) => s.file);
    // In "packages/next", whatever the other packages have closer to the top.
    const isPackage = (f: RepoFile) => /^(packages|crates)\//.test(f.path) && isInOwn({ ...f, path: f.path.split("/").slice(0, 3).join("/") }, map);
    // An "index" opens its own folder. "src/build/index.ts" isn't the door of Next.js, and "src/bin/next.ts" is.
    const isInside = (f: RepoFile) => isPackage(f) && !/^[^/]+\/[^/]+\/((src|lib)\/)?[^/]+$/.test(f.path);
    const opensAll = (f: RepoFile) => Number(isInside(f) ? stem(f).toLowerCase() === plain : isFirst(f));
    const door = doors.sort((a, b) => Number(isPackage(b)) - Number(isPackage(a)) || depth(a) - depth(b) || Number(isInOwn(b, map)) - Number(isInOwn(a, map)) || opensAll(b) - opensAll(a) || roads(b) - roads(a))[0];
    const opens = (a: RepoFile, b: RepoFile) => next.get(a.path)?.includes(b.path) ?? false;
    const opener = doors.find((f) => depth(f) === depth(door) && isInOwn(f, map) === isInOwn(door, map) && isFirst(f) === isFirst(door) && opens(f, door) && !opens(door, f)) ?? door;
    return opener && inFirstChapter(opener, files);
  };
  // The settings of a program in Visual Basic name its first window. Another one can be called "main".
  const saysFirst = (f: RepoFile) => f.language === "visual_basic" && !!f.starts, isSaid = code.some(saysFirst);
  const withName = code.filter((f) => !STANDS_IN.test(f.path)).filter((f) => isSaid && f.language === "visual_basic" ? saysFirst(f) : isFirst(f) || isNamesake(f) || [project, plain].includes(stem(f).toLowerCase()));
  const written = withName.filter((f) => !/(^|\/)dist\//.test(f.path) && !IN_CONFIG.test(f.path)); // a tool made what's in "dist", and "config/app.php" has settings
  const isNext = map.files.some((f) => /(^|\/)next\.config\.\w+$/.test(f.path)), likely = first(written.length ? written : withName);
  const named = isNext && likely ? homeInNext(likely, code) : likely;
  const inExample = map.files.filter((f) => f.begins && isOwnReadme(f, map)).sort((a, b) => depth(a) - depth(b))[0]?.begins;
  const shown = code.find((f) => f.path === inExample);
  // "Moya.h" has nothing in it and leads nowhere, and "okcurl" is only a tool that comes with OkHttp.
  const isBetter = shown && named && ((!isFirst(named) && !roads(named) && !named.symbols?.length) || (isInOwn(shown, map) && !isInOwn(named, map)));
  const found = isBetter ? shown : named;
  const scene = firstScene(map);
  if (scene && !(shown && isInOwn(shown, map))) return scene;
  const other = found && doorForOthers(map, found, code.filter((f) => withName.includes(f) || stem(f) === "__init__"), isBeside);
  // Flask's "__init__.py" only passes on the names of other files. The readme's first name leads to "app.py", with Flask itself.
  if (other && stem(other) === "__init__" && shown && isInOwn(shown, map)) return { file: shown, why: IN_README };
  if (other) return { file: other, why: "Tests and examples use the project through this file, so that's where other people's code comes in." };
  const run = map.files.filter((f) => f.runs && isOwnReadme(f, map)).sort((a, b) => depth(a) - depth(b))[0]?.runs, told = code.find((f) => f.path === run);
  // A project can be a collection of small programs, like one for every algorithm. None of them starts all the others.
  // A script in "bin" or "scripts" is a tool that comes with it.
  // Rust runs a "build.rs" before it makes the program.
  const programs = code.filter((f) => isProgram(f) && !/(^|\/)(\.|build\.rs$)/.test(f.path) && !(f.starts && /(^|\/)(bin|scripts?|tools?)\//.test(f.path))), alone = programs.filter((f) => !f.importedBy);
  const kinds = new Set(programs.map((f) => f.language));
  const leadsFar = named && !alone.includes(named) && programs.includes(named) && (depth(named) <= 2 || isInOwn(named, map)) && reach(named) > 3; // the tool that checks all those small programs
  if (!leadsFar && alone.length >= 10 && alone.length * 5 >= code.filter((f) => kinds.has(f.language)).length) {
    const one = named && alone.includes(named) ? named : first(alone)!, holds = `The project holds ${count(alone.length, "separate program")}.`;
    if (told && one !== named && alone.includes(told)) return { file: told, why: `${holds} This is the one that the readme says to run.` };
    return { file: one, isGuess: true, why: `${holds} This one is a place to begin.` };
  }
  const sketches = code.filter(isSketch).length > 1 ? map.files.filter(isSketch).length : 1;
  if (named && !isBetter && isSketch(named) && sketches > 1) return { file: named, isGuess: true, why: `The project holds ${sketches} separate programs for an electronics board. This one is a place to begin.` };
  const [, , folders, kind] = (isNext && !isBetter && named && IN_NEXT.exec(named.path)) || [];
  if (named && kind === "page" && isHome(folders)) return { file: named, why: "The first page people see." };
  if (named && kind === "layout" && isHome(folders) && !folders?.includes("(")) return { file: named, why: AROUND_EVERY_PAGE };
  if (named && !isBetter) return { file: named, why: isProgram(named) ? whyFirst(named) : isSketch(named) ? "The board starts here: it runs setup once, and then loop again and again." : named.web?.is === "page" && isFirst(named) ? "The first page visitors see." : isFirst(named) ? "Judging by its name, the project starts here." : "It has the name of the project itself, so that's most likely where it starts." };
  if (told) return { file: told, why: "The readme says to run this file." };
  const pack = first(code.filter((f) => stem(f) === "__init__" && f.path.includes("/")));
  if (pack) return { file: pack, why: `Python opens this file first when other code asks for "${pack.path.split("/").at(-2)}".` };
  if (shown) return { file: shown, why: IN_README };
  // In an app with windows many files can start on their own, to try them out. The real start leads to much of the project.
  const real = programs.filter((f) => !/^test|test$/i.test(stem(f))).slice(0, 80), furthest = Math.max(...real.map(reach));
  const starts = real.filter((f) => reach(f) >= furthest / 2), unused = starts.filter((f) => !f.importedBy);
  const opening = starts.filter((f) => /^(splash|loading|welcome|log_?in|sign_?in)/i.test(stem(f))); // the window people see first
  const program = first([unused, opening, starts, programs].find((some) => some.length) ?? []);
  if (program) {
    const isSure = programs.length === 1 || (unused.length === 1 && program === unused[0]);
    return { file: program, why: isSure ? whyFirst(program) : `${program.starts ? "You can run several of the files" : "Several files hold main, where a program starts"}. ${opening.includes(program) ? "Judging by its name, this one comes first" : "This one leads to much of the project"}.` };
  }
  if (code.length === 1) return { file: code[0], isGuess: true, why: "It's the only file with code, so begin here." };
  const most = [...code].sort((a, b) => roads(b) - roads(a))[0];
  return most ? { file: most, isGuess: true, why: `No file has a name that says where the project starts, so ${roads(most) ? "begin with the one that uses the most others" : "this is just a place to begin"}.` } : null;
}

const doors = new WeakMap<RepoMap, FrontDoor | null>();
/** The front door of the whole project. */
export function doorOf(map: RepoMap): FrontDoor | null {
  if (!doors.has(map)) doors.set(map, frontDoor(map));
  return doors.get(map)!;
}

/** The scene that the game starts in. A project can also be about something else, with a small game to try it out. */
function firstScene(map: RepoMap): FrontDoor | undefined {
  const roots = map.files.map((f) => /^(.*\/)?(?:project\.godot|ProjectSettings\/EditorBuildSettings\.asset)$/.exec(f.path)).filter((m) => m !== null).map((m) => m[1] ?? "");
  const scenes = map.files.filter((f) => f.opensGame && !isTest(f.path)).sort((a, b) => depth(a) - depth(b));
  const isAGame = map.files.filter((f) => roots.some((root) => f.path.startsWith(root))).length * 2 >= map.files.length;
  if (!isAGame) return undefined;
  if (!scenes.length) {
    const all = map.files.filter((f) => f.path.endsWith(".unity") && !isTest(f.path));
    return all.length === 1 ? { file: all[0], why: "It's the only scene of the game, so the game starts here." } : undefined;
  }
  if (scenes.length === 1) return { file: scenes[0], why: "The game starts in this scene, as its settings say." };
  return { file: scenes[0], isGuess: true, why: `The project holds ${scenes.length} separate games. This is the first scene of one of them.` };
}

/** What a first tour can stop at. */
export const isCode = (f: RepoFile) => !isUnread(f) && f.parsedBy !== "none" && !isSupporting(f.path) && f.lines > 0;
