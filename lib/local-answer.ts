// Answers without AI: which files a question is about, with facts from the map as captions.
import { whereElse, withoutCopies } from "./copies.ts";
import { isFrame } from "./file-routes.ts";
import { besideTheCode, onlySoundsLikeATest, isStillWithoutTests, isSupporting, isTest, isUnread, pageRole, pluginsIn } from "./files.ts";
import { ownQuestions } from "./own-questions.ts";
import { thePart, whatItShows } from "./page-parts.ts";
import { dirOf } from "./paths.ts";
import { jobOf } from "./jobs.ts";
import { authorsWords, filesWithTests, isProgram, isSketch, OPENS_AN_APP, purposesOf, roleOf } from "./purpose.ts";
import { filesToRead, type Reading, readingStops } from "./reading.ts";
import { askedPieces, asksForLogin, asksForTests, goodMatches, hasOnlySampleTests, isGeneral, relevantFiles, type Match, wordIndex, wordsIn } from "./relevant.ts";
import { isSecretFile } from "./secrets.ts";
import { isNoPage } from "./showing.ts";
import { diagramOf, type Answer, type Stop } from "./tour.ts";
import type { CodeSymbol, RepoFile, RepoMap } from "./types.ts";
import { howUsed, usageOf } from "./usage.ts";
import { count, isInFolder, isReadme, nameOfFile, namesOfFiles } from "./words.ts";

const ABOUT_TESTING = /\b(unit|e2e)?(test|spec)(s|ed|ing)?\b/i;

export function answerBySearch(map: RepoMap, question: string): Answer {
  const good = goodMatches(map, question);
  // Guzzle keeps its tests out of its downloads. Files with "test" somewhere in them would be a wrong answer then.
  if (ABOUT_TESTING.test(question) && map.stats.keptOut?.some((path) => isTest(`${path}/`)) && !good.some((m) => m.called || isTest(m.file.path))) {
    return { question, text: "The project has tests, but keeps them out of its downloads. So they can't be on this map.", stops: [], diagram: null, by: "search" };
  }
  if (!good.length && asksForTests(question)) {
    const empty = map.files.filter(isStillWithoutTests), by = [...new Set(empty.flatMap((f) => f.starter ?? []))];
    const text = by.length ? `The only tests on this map came with ${by.join(" and ")}. They say little or nothing about this project.`
      : empty.length ? "This project has files for tests, but there are none in them yet." : "There are no tests on this map.";
    return { question, text, stops: [], diagram: null, by: "search" };
  }
  if (!good.length && asksForLogin(question)) {
    return { question, text: "No file or function on this map is named after logging in, so there may be no login here.", stops: [], diagram: null, by: "search" };
  }
  // "How does this work?" names nothing in particular, so show the most important places.
  if (!good.length && isGeneral(question)) return { ...highlightsTour(map), question };
  // What the question calls by its name comes first. That's what someone wants to see.
  const called = good.filter((m) => m.called);
  const middle = called.length ? undefined : (inBetween(map, good.map((m) => m.file)) ?? onTheServer(map, good));
  const others = [...good.filter((m) => !m.called).map((m) => m.file), ...(middle ? [middle.file] : [])], byUse = inOrderOfUse(map, others);
  const matches = new Map(good.map((m) => [m.file.path, m]));
  const bestFirst = !called.length && ASKS_FOR_A_PLACE.test(question) && good[0]?.score > (matches.get(byUse[0]?.path)?.score ?? 0) * CLEARLY_BETTER;
  const ordered = [...called.map((m) => m.file), ...(bestFirst ? others : byUse)];
  const isByJob = good.some((m) => m.does);
  const job = good.every((m) => m.does) ? good[0]?.job : undefined;
  const fits = (one: boolean) => (job ? `here ${one ? "has" : "have"} to do with ${job}` : isByJob ? `${one ? "fits" : "fit"} your question` : `${one ? "matches" : "match"} your question by name`);
  const names = namesOfFiles(ordered.map((f) => f.path), map.files);
  // Flask handles no payments, but one of its tests is about an "order". A test only checks what other code does.
  const onlyTests = !called.length && !ABOUT_TESTING.test(question) && good.length > 0 && good.every((m) => isTest(m.file.path));
  const asking = askingFor(map, ordered), nameOf = (f: RepoFile) => names.get(f.path)!;
  const why = (file: RepoFile) => (file === middle?.file ? middle.why(nameOf) : matches.get(file.path)!.does ?? asking.get(file)?.(nameOf) ?? found(matches.get(file.path)!.words));
  const captionOf = (file: RepoFile) => {
    const says = facts(file, map, askedPieces(map, question, file), file === middle?.file ? "" : matches.get(file.path)!.does);
    // "It answers requests to the server: orders." says it already.
    if (says.startsWith(why(file).slice(0, -1))) return says;
    const called = why(file) === "It's a page." ? asInTheList(file, map) : undefined; // It's the page "Our pies".
    return `${called?.startsWith("It's the page \"") ? called : why(file)} ${says}`;
  };
  const stops = ordered.map((file): Stop => ({ path: file.path, title: names.get(file.path)!, caption: [captionOf(file), whereElse(map, file)].filter(Boolean).join(" ") }));
  return {
    question,
    text: called.length
      ? whereItIs(called, stops)
      : onlyTests
      ? `Only ${stops.length === 1 ? "a file for tests matches" : `${stops.length} files for tests match`} your question by name, so there may be no code for it here.`
      : stops.length === 1
      ? `One file ${fits(true)}.`
      : stops.length
      ? `${count(good.length, "file")} ${fits(false)}${middle ? `, and ${names.get(middle.file.path)} ${middle.does ?? "connects the page with the server"}` : ""}. ${bestFirst ? BEST_FIRST : orderOf(map, ordered)}`
      : "No file or function name matches your question. Try the word a programmer would use, such as \"auth\" for logging in.",
    stops,
    diagram: diagramOf(stops, map),
    by: "search",
  };
}

/** The files that ask the server for a page, when all three are in the answer. That says more about "staff.ts" than the word that led to it. */
function askingFor(map: RepoMap, shown: RepoFile[]): Map<RepoFile, (nameOf: (file: RepoFile) => string) => string> {
  // "auth.config.ts" has the addresses in it that others ask.
  const at = new Map(shown.map((f) => [f.path, f])), asks = map.edges.filter((e) => e.asks && at.has(e.from) && at.has(e.to) && !isTest(e.from) && !/[.]config[.]\w+$/.test(e.from));
  const says = new Map<RepoFile, (nameOf: (file: RepoFile) => string) => string>();
  for (const { from, to } of asks) {
    const page = shown.find((f) => !isTest(f.path) && map.edges.some((e) => e.type === "import" && e.from === f.path && e.to === from));
    // A page that asks the server itself too has its own road there, and one that asks two parts of it needs a longer story.
    if (!page || asks.some((e) => e.from === page.path || (e.from === from && e.to !== to))) continue;
    says.set(at.get(from)!, (nameOf) => `${nameOf(page)} uses it to ask the server, and ${nameOf(at.get(to)!)} answers.`);
  }
  return says;
}

/** A file that no word of the question led to, and why it's in the answer all the same. */
interface Added {
  file: RepoFile;
  why: (nameOf: (file: RepoFile) => string) => string;
  /** What it does for the others, when that's something else than connecting them. */
  does?: string;
}

/**
 * The file between a page and the code that does the work. "How does login work?" finds "userActions.js" in the browser and
 * "userController.js" on the server by their names, but not "userRoutes.js", which the first one asks and which leads to the second.
 */
function inBetween(map: RepoMap, found: RepoFile[]): Added | undefined {
  const inside = new Map(found.map((f) => [f.path, f])), asked = new Map<string, RepoFile>(), asking = new Map<string, Set<string>>();
  for (const e of map.edges) {
    if (!e.asks) continue;
    if (inside.has(e.from) && inside.has(e.to)) return undefined; // the two sides are connected already
    if (inside.has(e.from) && !asked.has(e.to)) asked.set(e.to, inside.get(e.from)!);
    if (inside.has(e.to)) asking.set(e.from, (asking.get(e.from) ?? new Set()).add(e.to));
  }
  const fileAt = (path?: string) => map.files.find((f) => f.path === path);
  // Or "Login.js" asks nothing itself, but uses "APIUtils.js", which asks "AuthController.java".
  const helper = () => {
    const uses = map.edges.filter((e) => e.type === "import" && inside.has(e.from) && asking.has(e.to) && !asking.get(e.to)!.has(e.from) && fileAt(e.to)?.language !== "html"); // a page only borrows its frame from "base.html"
    const page = found.find((f) => uses.some((e) => e.from === f.path)), file = fileAt(uses.find((e) => e.from === page?.path)?.to);
    const answers = file && found.find((f) => asking.get(file.path)!.has(f.path));
    return page && answers ? { file, why: (nameOf: (file: RepoFile) => string) => `${nameOf(page)} uses it to ask the server, and ${nameOf(answers)} answers.` } : undefined;
  };
  if (!asked.size) return asking.size ? helper() : undefined;
  const leads = map.edges.filter((e) => e.type === "import" && inside.has(e.to) && e.from !== e.to);
  const works = new Map<string, RepoFile[]>();
  for (const f of found) {
    // "LoginVM.java" says what a login looks like, and does nothing itself.
    if (jobOf(f, f.symbols?.[0])?.says === "Describes what the data looks like") continue;
    // Every part of a server leads to the database. Only what just one of them leads to says that it's the right one.
    const [only, ...others] = leads.filter((e) => e.to === f.path && asked.has(e.from));
    if (only && !others.length && asked.get(only.from) !== f) works.set(only.from, [...(works.get(only.from) ?? []), f]);
  }
  const [path, all] = [...works].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  const file = fileAt(path);
  if (!path || !file || !all) return helper();
  // "auth.js" logs people in with the help of "jwts.js", and "authMiddleware.js" only stands at the door.
  const own = all.filter((f) => !/middleware|guard/i.test(f.path)), helps = (f: RepoFile) => leads.some((e) => e.to === f.path && all.some((g) => g.path === e.from));
  const does = own.find((f) => !helps(f)) ?? own[0] ?? all[0];
  return { file, why: (nameOf) => `${nameOf(asked.get(path)!)} asks the server here, and ${nameOf(does)} does the work.` };
}

/**
 * The file of the server that answers, when nothing on the server fits the question by name. "How is a comment created?" finds
 * "CommentForm.js" and "actions/post.js", and the server keeps comments in "api/posts.js".
 */
function onTheServer(map: RepoMap, found: Match[]): Added | undefined {
  const { sideOf } = wordIndex(map);
  if (!sideOf || found.some((m) => sideOf(m.file) === "server")) return undefined;
  // Pages that fit as well as the best one. "loadUser" isn't about how comments are loaded.
  const pages = new Map(found.filter((m) => sideOf(m.file) === "browser" && m.words.includes(found[0].words[0])).map((m) => [m.file.path, m.file]));
  const asks = map.edges.filter((e) => e.asks && pages.has(e.from)), [first] = asks;
  const file = first && asks.every((e) => e.to === first.to) ? map.files.find((f) => f.path === first.to) : undefined;
  return file && { file, why: (nameOf) => `${nameOf(pages.get(first.from)!)} asks the server here.`, does: "answers on the server" };
}

/** '"useCart" is in useCart.ts. 2 other files match your question by name.' */
function whereItIs(called: Match[], stops: Stop[]): string {
  const name = called[0].called!;
  const isFile = `/${called[0].file.path}`.toLowerCase().endsWith(`/${name.replace(/\\/g, "/").toLowerCase()}`);
  const which = called.length === stops.length ? "These" : "The first";
  const where = called.length > 1 ? `${which} ${called.length} stops have the ${new Set(called.map((m) => m.called)).size > 1 ? "names" : "name"} you asked about.` : isFile ? `${stops[0].title} is the first stop.` : `"${name}" is in ${stops[0].title}.`;
  const others = stops.length - called.length;
  if (!others && isFile && called.length === 1) return "One file has this name.";
  return others ? `${where} ${count(others, "other file")} ${others === 1 ? "matches" : "match"} your question by name.` : where;
}

const found = (words: string[]) => (words.length ? `Found by ${words.slice(0, 3).map((w) => `"${w}"`).join(", ")}.` : "Found next to the others.");

/** 'Its author wrote: "Keeps people logged in."' */
const inOwnWords = (file: RepoFile) => {
  const words = authorsWords(file);
  return words && `Its author wrote: "${words.replaceAll('"', "'")}"`;
};

/** Many an "index.ts" holds nothing itself: "It leads on to cart.ts, pay.ts and 3 other files." */
function leadsTo(file: RepoFile, map: RepoMap): string | undefined {
  const paths = [...new Set(map.edges.filter((e) => e.from === file.path && e.to !== file.path && e.type === "import" && e.kind !== "folder").map((e) => e.to))];
  if (!paths.length) return undefined;
  const names = [...namesOfFiles(paths, map.files).values()], left = paths.length - 2;
  return `It leads on to ${left > 0 ? `${names[0]}, ${names[1]} and ${count(left, "other file")}` : names.join(" and ")}.`;
}

const listed = new WeakMap<RepoMap, ReturnType<typeof purposesOf>>();
const DOES = /^(Answers|Becomes|Changes|Checks|Cleans|Connects|Controls|Decides|Describes|Draws|Finds|Gets|Gives|Helps|Holds|Keeps|Lets|Lists|Loads|Makes|Names(?= the)|Opens|Passes|Puts|Remembers|Runs|Says|Sees|Sends|Sets|Shows|Starts|Tells)(?= )/;

/** What the list of files says about this one, as part of a caption: "It draws a part of the screen: search icon." */
function asInTheList(file: RepoFile, map: RepoMap): string | undefined {
  if (!listed.has(map)) listed.set(map, purposesOf(map));
  const { text, by } = listed.get(map)!.get(file.path)!;
  // The name stands above the caption already.
  if (by !== "map" || /^(Judging by|The front door|(A|An) \w+, judging)/.test(text)) return undefined;
  const says = text.replace(/ (It leads to|Behind it:) .*$/, "");
  return DOES.test(says) ? `It ${says[0].toLowerCase()}${says.slice(1)}` : /^(An?|The (page|layout|template)|Part of|Work) /.test(says) ? `It's ${says[0].toLowerCase()}${says.slice(1)}` : says;
}

/** The class "OrdersApi" in "OrdersApi.java", and "OrdersController" in "orders_controller.rb". */
const isCalledLike = ({ name, kind }: CodeSymbol, file: RepoFile) =>
  (kind === "class" || kind === "type") && [name, nameOfFile(file.path).replace(/(?<=.)\.\w+$/, "")].map((text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).every((text, _, [first]) => text === first);

/**
 * "Look at OrdersApi" tells nothing new about a file with that name. What the list of files says about it does: "It checks that
 * cart.js works." or "It can add order and find orders." Undefined when that's nothing new either.
 */
function whatItCan(file: RepoFile, map: RepoMap, told?: string): string | undefined {
  const says = asInTheList(file, map), can = says && /(?<=\. )It can (?!\w+\.$).*$/.exec(says)?.[0]; // "It can handle." is nothing new either
  if (!says || (told && !says.startsWith(told.slice(0, -1)))) return can;
  return /^The code for [^,.]*\./.test(says) ? can : says;
}

/**
 * What its author wrote, or else "It holds 12 named pieces, such as login and logout." And then "7 other files use it."
 * With one or two pieces that the question is about, it starts with "Look at resetPassword on line 62."
 * A page is told by what people see of it: 'It shows a menu and a form called "login".'
 * `told` is what the caption says about the file already.
 */
function facts(file: RepoFile, map: RepoMap, asked: CodeSymbol[] = [], told?: string): string {
  const pieces = [...new Set([...asked, ...(file.symbols ?? []).filter((s) => ((s.kind !== "method" && file.language !== "gdscript") || !s.name.startsWith("_")) && s.name !== "Props")])];
  const parts = pieces.filter((s) => s.kind === "part"), names = [...new Set(pieces.filter((s) => s.kind !== "part").map((s) => s.name))];
  // "Tree::Tree" and "Tree::~Tree" only make a tree in C++ and clean it up again.
  const telling = names.filter((name) => !/(?:^|::)(\w+)::~?\1$/.test(name)), [one, two] = telling.length > 1 ? telling : names;
  // Nearly everything in a test has "test" in its name.
  const itself = (asked.length === 1 || isTest(file.path)) && asked.some((s) => isCalledLike(s, file)) ? inOwnWords(file) || whatItCan(file, map, told) : undefined;
  const look = !itself && names.length + parts.length > 2 && asked.length > 0 && asked.length <= 2 ? `Look at ${asked.map((s) => `${s.kind === "part" ? thePart(s.name) : s.name} on line ${s.line}`).join(" and ")}.` : "";
  const leads = pieces.length ? undefined : leadsTo(file, map);
  const role = pieces.length ? undefined : roleOf(file, !!leads);
  const job = role ? `It ${role[0].toLowerCase()}${role.slice(1)}` : pieces.length || told !== undefined ? undefined : asInTheList(file, map);
  const holds = itself || [look, inOwnWords(file)].filter(Boolean).join(" ") || (pieces.length ? [parts.length && whatItShows(parts, asked), names.length && `${parts.length ? "Its code" : "It"} holds ${names.length > 2 ? `${names.length} named pieces, such as ${one} and ${two}` : names.join(" and ")}.`].filter(Boolean).join(" ") : [job, leads].filter(Boolean).join(" ") || `It has ${count(file.lines, "line")}.`);
  return `${holds} ${howUsed(usageOf(map).get(file.path))}`.trim();
}

/** The roads between these files: what each of them uses. */
function usesAmong(map: RepoMap, files: RepoFile[]): Map<string, Set<string>> {
  const uses = new Map(files.map((f) => [f.path, new Set<string>()]));
  for (const { from, to } of map.edges) if (from !== to && uses.has(to)) uses.get(from)?.add(to);
  return uses;
}

/**
 * Files that use others come first, so a tour follows the same path as the program. Next comes what the last stop uses, unless a
 * later stop uses it too: then it waits for that one. Between files that don't use each other, the order stays as it was.
 */
export function inOrderOfUse(map: RepoMap, files: RepoFile[]): RepoFile[] {
  const uses = usesAmong(map, files), byPath = new Map(files.map((f) => [f.path, f]));
  const leadsTo = new Map(files.map(({ path }) => {
    const reached = new Set(uses.get(path));
    for (const at of reached) for (const to of uses.get(at)!) reached.add(to); // a set also visits what is added on the way
    return [path, reached];
  }));
  // A path starts at a file that nothing uses, or at the first one of a circle of files that use each other.
  const starts = files.map((f) => f.path).filter((path) => files.every((f) => !leadsTo.get(f.path)!.has(path) || leadsTo.get(path)!.has(f.path)));
  // In a circle they can't all come first. The road that leads back to where we came from doesn't count.
  const seen = new Set<string>(), around = new Set<string>();
  const cutCircles = (path: string) => {
    seen.add(path);
    around.add(path);
    for (const to of uses.get(path)!) {
      if (around.has(to)) uses.get(path)!.delete(to);
      else if (!seen.has(to)) cutCircles(to);
    }
    around.delete(path);
  };
  const first: string[] = [];
  for (const path of starts) {
    if (seen.has(path)) continue;
    first.push(path);
    cutCircles(path);
  }
  // From the last path to the first: a file gets its place when everything that it uses has one.
  const placed = new Set<string>();
  const place = (path: string) => {
    for (const to of [...uses.get(path)!].reverse()) if (!placed.has(to)) place(to);
    placed.add(path);
  };
  first.reverse().forEach(place);
  return [...placed].reverse().map((path) => byPath.get(path)!);
}

const BEST_FIRST = "The best match comes first.";
/**
 * "How does login work?" asks for the way through the code. "Where are the settings?" only asks for a place, and every file that
 * reads "settings.py" would come before it in the order of use. When those fit as well, the way through the code says more.
 */
const ASKS_FOR_A_PLACE = /^\W*where\b/i;
const CLEARLY_BETTER = 1.2;

/** What the order of the stops means. It's only said when it's true. */
function orderOf(map: RepoMap, ordered: RepoFile[]): string {
  const uses = usesAmong(map, ordered);
  if (![...uses.values()].some((paths) => paths.size)) return BEST_FIRST;
  const isCircle = ordered.some((f, i) => ordered.slice(0, i).some((earlier) => uses.get(f.path)!.has(earlier.path)));
  return `Each one comes before the files it uses${isCircle ? ", unless they use each other" : ""}.`;
}

const FIRST_NAMES = /^(main|index|app|server|cli|__main__|manage|program|lib|mod|start|run)(\.[^.]+)?$|^(page|layout)\.[jt]sx?$/i; // "page.tsx" opens a Next.js app, "page.html" is just a page
/** "config/app.php" has the settings of the app, and "config/mail.php" those for its emails. Neither does the work. */
const IN_CONFIG = /(^|\/)config\/[^/]+$/i;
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
const CODEIGNITER_ROUTES = /(^|\/)(application\/config\/routes|app\/Config\/Routes)\.php$/;
const WITH_CODEIGNITER = /(^|\/)((application\/config|app\/Config)\/\w+|(errors|public)\/.+|index|welcome_message)\.php$/;
const AROUND_EVERY_PAGE = "This file goes around every page, so you see it wherever you are.";
const IN_README = "It's the first file that the examples in the readme use, so that's where people start with this project.";
const RUNS_FIRST = "The program starts here: this file holds main, which runs first.";
const SAYS_SO_ITSELF = "The program starts here: this file says itself what to do when you run it.";
/** Why the program starts in this file. */
const whyFirst = (file: RepoFile) => (file.language === "visual_basic" && file.starts ? "The program opens this window first, as its settings say." : file.starts ? SAYS_SO_ITSELF : RUNS_FIRST);
const isStyle = (f: RepoFile) => /^(css|scss|sass|less)$/.test(f.language);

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

const depth = (f: RepoFile) => f.path.split("/").length;
/** In "packages/zod", in "packages/babel-core", or in "packages/next" when the project is called "next.js". */
const isInOwn = (f: RepoFile, { repo: { name } }: RepoMap) => [name, `${name}-core`, name.replace(/\.js$/i, "")].some((own) => isInFolder(own, f.path));
/** The readme of the whole project, or the one that's right in the project's own package. Deeper, it's about a small part. */
const isOwnReadme = (f: RepoFile, map: RepoMap) => depth(f) === 1 || isInOwn({ ...f, path: f.path.split("/").slice(-2).join("/") }, map);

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
 * like Java or C can have any name, but it always starts with "main".
 */
function frontDoor(map: RepoMap, allCode: RepoFile[], leaving: Map<string, number>, isBeside: (path: string) => boolean): { file: RepoFile; why: string; isGuess?: boolean } | null {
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

/** The scene that the game starts in. A project can also be about something else, with a small game to try it out. */
function firstScene(map: RepoMap): { file: RepoFile; why: string; isGuess?: boolean } | undefined {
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

// What a first tour can stop at.
const isCode = (f: RepoFile) => !isUnread(f) && f.parsedBy !== "none" && !isSupporting(f.path) && f.lines > 0;
const isTestCode = (f: RepoFile) => f.parsedBy !== "none" && !isSketch(f) && isTest(f.path) && !isStillWithoutTests(f);

/** What the stops of a first tour tell, with only what this tour really has. */
/** The same for a project that people read: "what it's for, what's in 3 of its folders, and its longest document". */
function aboutReading(stops: Stop[], { kind }: Reading): string {
  const has = (title: string) => stops.some((s) => s.title === title), folders = stops.length - +has("The welcome sign") - +has("The longest read");
  const told = [has("The welcome sign") && "what it's for", folders > 0 && (folders > 1 ? `what's in ${folders} of its folders` : "what it holds"), has("The longest read") && `its longest ${kind}`].filter((t) => t !== false);
  const unread = kind === "file" ? " RepoPolis doesn't read this kind of file, so it can't say how they work together." : "";
  return `${count(stops.length, "stop")} to begin with, chosen from the map: ${asList(told)}.${unread}`;
}

const asList = (told: string[]) => (told.length < 3 ? told.join(" and ") : `${told.slice(0, -1).join(", ")}, and ${told.at(-1)}`);

function aboutTour(stops: Stop[], knowsStart: boolean): string {
  const has = (...titles: string[]) => stops.some((s) => titles.includes(s.title));
  const readme = has("The welcome sign");
  if (stops.length === 1 && readme) return "Just one stop, the readme. The map shows no code of the project itself to take you to.";
  const told = [readme && "what it's for", has("The front door") && (knowsStart ? "where it starts" : "where to begin"), has("The power station") && "what everything leans on", has("The inspector") && "how it's tested"].filter((t) => t !== false);
  return `${stops.length === 1 ? "The one stop that tells" : `${count(stops.length, "stop")} that tell`} you the most, chosen from the map: ${asList(told)}.`;
}

/** A first walk through any project: its readme, where it starts, what everything leans on, and its tests. */
export function highlightsTour(map: RepoMap): Answer {
  const beside = besideTheCode(map), isPlugin = pluginsIn(map);
  const code = map.files.filter((f) => isCode(f) && !beside(f.path));
  const leaving = new Map<string, number>();
  for (const e of map.edges) leaving.set(e.from, (leaving.get(e.from) ?? 0) + 1);
  const stops: Stop[] = [];
  const add = (file: RepoFile | undefined, title: string, caption: string) => {
    if (file && !stops.some((s) => s.path === file.path)) stops.push({ path: file.path, title, caption: [caption, whereElse(map, file)].filter(Boolean).join(" ") });
  };

  const tour = (text: string): Answer => ({ question: "A first tour of this project", text, stops, diagram: diagramOf(stops, map), by: "search" });

  const door = frontDoor(map, code, leaving, beside), start = door?.file;
  // Zod's top folder only has a link to its readme, which lies in "packages/zod". The one in "packages/tsc" says nothing about Zod.
  // And Redux Toolkit's is in "packages/toolkit", with the code. The one in "docs" says how to write the documents.
  const tells = (f: RepoFile) => (isOwnReadme(f, map) ? 3 : beside(f.path) ? 0 : start?.path.startsWith(`${dirOf(f.path)}/`) ? 2 : 1);
  // One deep in the project is about its own folder. Without one at the top, GitHub shows the one in "docs".
  const readmes = map.files.filter(isReadme), isAtTop = readmes.some((f) => depth(f) === 1), isAboutAll = (f: RepoFile) => !start || tells(f) > 1 || (!isAtTop && /^(docs|\.github)\/[^/]+$/i.test(f.path));
  const readme = readmes.filter((f) => !f.starter && isAboutAll(f)).sort((a, b) => tells(b) - tells(a) || depth(a) - depth(b) || a.path.length - b.path.length)[0]; // "readme.md" before "readme_zh-CN.md"
  add(readme, "The welcome sign", "The readme. It says what the project is for and how to run it, so start here.");

  const reading = filesToRead(map, code);
  if (reading) {
    for (const { file, title, caption } of readingStops(map, reading)) add(file, title, caption);
    return tour(aboutReading(stops, reading));
  }

  if (door) add(door.file, "The front door", `${[door.why, inOwnWords(door.file)].filter(Boolean).join(" ")}${leaving.get(door.file.path) ? ` It leads to ${count(leaving.get(door.file.path)!, "other place")}.` : ""}`);

  // Protocol code that a tool made can be used by everything, but nobody reads or changes it. Some projects have nothing else.
  // And a ".d.ts" only tells TypeScript what other code looks like.
  const byHand = [code.filter((f) => !f.made && !/\.d\.[cm]?ts$/.test(f.path)), code.filter((f) => !f.made), code].find((some) => some.length) ?? [];
  // Pages of a website link to each other, but nothing leans on a page because of that.
  const usage = usageOf(map), users = (f: RepoFile) => usage.get(f.path)?.uses ?? 0;
  const shared = [...byHand].sort((a, b) => users(b) - users(a)).filter((f) => users(f) > 1 && f !== start);
  // Nor does the project lean on what hardly anything but its tests uses. 262 tests of React share one file with helpers.
  const inCode = usageOf({ edges: map.edges.filter((e) => !isTest(e.from)) }), leant = shared.filter((f) => (inCode.get(f.path)?.uses ?? 0) * 20 >= users(f));
  const used = withoutCopies(map, leant.length ? leant : shared, (f) => f, start?.path);
  // Every page takes in the same style sheet, header and footer. Where most of the code does the work behind the pages, one of those is enough.
  const isLook = (f: RepoFile) => f.language === "css" || !!pageRole(f.path), working = byHand.filter((f) => !isStyle(f) && f.language !== "html").length;
  const busiest = (working * 2 > byHand.length && used.some((f) => !isLook(f)) ? used.filter((f) => !isLook(f) || f === used.find(isLook)) : used).slice(0, 3);
  const titles = ["The power station", "The crossroads", "The shared workshop"];
  busiest.forEach((f, i) => add(f, titles[i], `${facts(f, map)} A change here can be felt in ${usage.get(f.path)!.links || usage.get(f.path)!.asks ? "all that use it" : "all of them"}.`));
  if (!busiest.length) {
    const links = (f: RepoFile) => usage.get(f.path)?.links ?? 0;
    const most = byHand.filter((f) => links(f) > 1 && f !== start).sort((a, b) => links(b) - links(a))[0];
    if (most) add(most, "The crossroads", facts(most, map));
  }

  // CodeIgniter's own files are long because they come with explanations. Nobody of the project wrote those.
  const written = start && CODEIGNITER_ROUTES.test(start.path) ? byHand.filter((f) => !WITH_CODEIGNITER.test(f.path) || /(^|\/)views\/(?!errors\/|welcome_message)/.test(f.path)) : byHand;
  // "jest.config.js" is long because it lists every option there is. It's about a tool, and not about the project.
  const longest = [...(written.length ? written : byHand)].sort((a, b) => b.lines - a.lines), setsUp = setUpIn(map);
  const biggest = longest.find((f) => !setsUp(f.path) && f.lines >= 20) ?? longest[0];
  // In the city a test or an example can be the tallest, and then this tower isn't.
  const has = (fits: (f: RepoFile) => boolean) => map.files.some((f) => f.lines > (biggest?.lines ?? 0) && fits(f));
  const whose = has((f) => f.parsedBy !== "none" && !f.made && (beside(f.path) || isSupporting(f.path)) && !isTest(f.path)) ? "the project's own code" : "code";
  const byOthers = has((f) => !!f.made && code.includes(f)) ? " that people wrote themselves" : "", but = [has((f) => isTestCode(f) && !f.made) && "the tests", ...(["the settings", "the texts"] as const).map((what) => has((f) => code.includes(f) && !f.made && setsUp(f.path) === what) && what)].filter(Boolean);
  const apart = but.length ? `, apart from ${but.join(", ").replace(/, (?=[^,]*$)/, " and ")}` : "";
  if (biggest) add(biggest, "The tallest tower", `The longest piece of ${whose}${byOthers}${apart}, with ${count(biggest.lines, "line")}.${facts(biggest, map).replace(/^It has [\d,]+ lines?\./, "").replace(/^(?=\S)/, " ")}`);

  const tests = filesWithTests(map).filter((f) => !isPlugin(f.path)).sort((a, b) => b.lines - a.lines)[0];
  add(tests, "The inspector", "The biggest test file. Tests show how each piece is meant to be used, which makes them good reading.");

  return tour(stops.length ? aboutTour(stops, !door?.isGuess) : "This project has no code, tests or readme to stop at, so there's no tour.");
}

/**
 * False for a project with no code, tests or readme, such as a folder of pictures: its first tour would have no stops.
 * Any code file gives the tour a front door, so one file of any of these kinds is enough.
 * With AI, the AI makes the tour from any file it may read, such as documents and settings.
 */
export const hasFirstTour = (map: RepoMap, withAi = false) =>
  map.files.some((f) => (isReadme(f) && !f.starter) || isCode(f) || isTestCode(f) || (withAi && !isUnread(f) && !isSecretFile(f.path))) || !!filesToRead(map, []);

/**
 * Each question with words for its subject. A function called "send" doesn't mean that a project sends emails, and neither
 * does a check for an email address. So "send+email" stands for a file with both words in it. And "search-param" is one with
 * the first word and not the second, because "search params" are the end of an address.
 */
const QUESTIONS: [question: string, subject: string][] = [
  ["How does logging in work?", "login signin auth authentication"],
  ["How are payments handled?", "pay payment checkout billing invoice stripe"],
  ["How are errors handled?", "error exception"],
  ["How is data saved?", "save store storage database db sql persist repository"],
  ["How are requests handled?", "request route router endpoint"],
  ["How are pages shown?", "page view template screen"],
  ["Where are the settings?", "setting config configuration option preference env"],
  ["How are emails sent?", "mail mailer smtp send+email"],
  ["How does caching work?", "cache"],
  ["How does searching work?", "search-param-parameter"],
];
const ABOUT_TESTS = "How is it tested?";
/** What a toolkit wants in every project: "jest.config.js" and ".eslintrc.js" beside the list of packages, Laravel's "config/session.php", and its texts in "lang/en". */
function setUpIn(map: RepoMap): (path: string) => "the settings" | "the texts" | undefined {
  const homes = new Set(map.files.filter((f) => nameOfFile(f.path) === "package.json").map((f) => dirOf(f.path))), inPhp = map.files.some((f) => nameOfFile(f.path) === "composer.json");
  return (path) => {
    if (/^(\.[\w-]+|[\w.-]+\.config|gulpfile|[Gg]runtfile)\.[cm]?[jt]s$/.test(nameOfFile(path)) && homes.has(dirOf(path))) return "the settings";
    if (inPhp && path.endsWith(".php")) return /(^|\/)config\//.test(path) ? "the settings" : /(^|\/)lang\/[\w-]+\//.test(path) ? "the texts" : undefined;
  };
}
/** Settings for the tools around a project, such as "eslint.config.js". */
const FOR_TOOLS = /[.-](config|options)\.(?!php)\w+$|^settings\.gradle|\.d\.ts$/;

/** Example questions this project can actually answer, judged by the names in it. */
export function suggestQuestions(map: RepoMap, most = 3): string[] {
  const beside = besideTheCode(map);
  // Only the project's own code. GitHub's "pull request" template doesn't say how requests work.
  const own = wordIndex(map).known.filter(({ file }) => file.parsedBy !== "none" && !file.made && !beside(file.path));
  // In a library for lists or a program for the terminal, "page" and "screen" are about something else when nobody gets to see a page.
  const showsPages = (question: string) => relevantFiles(map, question, 3).some((m) => m.job === "what people see");
  const best = (question: string, fits: (path: string) => boolean) => relevantFiles(map, question, 3).find(({ file, does }) => does || (file.parsedBy !== "none" && fits(file.path)))?.score ?? 0;
  // "NoDescriptionsOption" in a file about something else is no place to look for settings. Their file or folder is called after them.
  const hasPlace = (question: string, subjects: string[][][]) => {
    const words = new Set(subjects.flatMap(([these]) => these));
    return relevantFiles(map, question, 3).some(({ file: { path } }) => !FOR_TOOLS.test(nameOfFile(path)) && path.split("/").slice(-2).flatMap(wordsIn).some((word) => words.has(word)));
  };
  // A game has scenes, and its "view" is what the camera sees.
  const isGame = map.files.some((f) => /(^|\/)project\.godot$|\.unity$/.test(f.path));
  // A shop has a store, a game about git has repositories, and some libraries only read SQL. Without a database, only words such as "save" count.
  const saves = wordIndex(map).saving.size > 0;
  const isOnTheWeb = wordIndex(map).answering.size > 0 || own.some(({ name, inside }) => ["http", "respons"].some((w) => name.has(w) || inside.has(w)));
  const scored = QUESTIONS.filter(([, subject]) => !isGame || !subject.startsWith("page")).map(([question, subject]) => {
    const isSaving = subject.startsWith("save");
    const subjects = subject.split(" ").filter((word) => !isSaving || saves || !/^(store|repository|sql)$/.test(word)).map((words) => words.split("-").map(wordsIn));
    const isAbout = (has: (word: string) => boolean) => subjects.some(([these, ...not]) => these.every(has) && !not.flat().some(has));
    // "config/mail.php" is in every project made with Laravel, also when it never sends an email. But "config/routes.php" says what answers a request.
    const about = own.filter(({ file, name, inside }) => !(subject.startsWith("page") && isNoPage(file)) && (/^(setting|request)/.test(subject) || !IN_CONFIG.test(file.path)) && (isAbout((w) => name.has(w)) || isAbout((w) => name.has(w) || inside.has(w))));
    const isNamed = about.some(({ file, name }) => !FOR_TOOLS.test(nameOfFile(file.path)) && isAbout((w) => name.has(w)));
    // One function called "toPage" says little in a big project. A file that's called after it does, or many functions.
    // And to wake up a card is a "request" too, for a board that reads them. On the web, some other file is about that as well.
    const fits = (isNamed || (about.length * 15 >= own.length && !subject.startsWith("page")) || (isSaving && saves)) && (!subject.startsWith("request") || isOnTheWeb) && (!subject.startsWith("page") || showsPages(question)) && (!(subject.startsWith("setting") || (isSaving && !saves)) || hasPlace(question, subjects));
    const paths = new Set(about.map(({ file }) => file.path));
    // Redis and a store can keep anything. "server-redis.ts" in a project that only sends messages with it doesn't show how caching works.
    return { question, score: fits ? best(question, (path) => paths.has(path)) : 0, only: subject === "cache" ? paths : undefined };
  });
  // A tour of four places shows more of a project than a single file, even when that file fits its question best.
  const shown = (question: string, only?: Set<string>) => Math.min(goodMatches(map, question).filter(({ file }) => only?.has(file.path) ?? true).length, 4) + 1;
  const usual = [...scored, { only: undefined, question: ABOUT_TESTS, score: hasOnlySampleTests(map) ? 0 : best(ABOUT_TESTS, (path) => isTest(path) || (wordsIn(path).includes("test") && !onlySoundsLikeATest(path))) }]
    .filter((q) => q.score > 4)
    .map((q) => ({ ...q, score: q.score * shown(q.question, q.only) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map((q) => q.question);
  const helpers = pluginsIn(map);
  return usual.length < most ? [...usual, ...ownQuestions(map, own.filter(({ file }) => !isTest(file.path) && !helpers(file.path)), most - usual.length)] : usual;
}
