// Answers without AI: which files a question is about, with facts from the map as captions.
import { whereElse, withoutCopies } from "./copies.ts";
import { besideTheCode, onlySoundsLikeATest, isStillWithoutTests, isSupporting, isTest, isUnread, pageRole, pluginsIn } from "./files.ts";
import { CODEIGNITER_ROUTES, depth, doorOf, IN_CONFIG, isCode, isOwnReadme, isStyle, WITH_CODEIGNITER } from "./front-door.ts";
import { ownQuestions } from "./own-questions.ts";
import { thePart, whatItShows } from "./page-parts.ts";
import { dirOf } from "./paths.ts";
import { jobOf } from "./jobs.ts";
import { authorsWords, filesWithTests, isSketch, purposesOf, roleOf } from "./purpose.ts";
import { filesToRead, type Reading, readingStops } from "./reading.ts";
import { askedPieces, asksForLogin, asksForTests, goodMatches, isGeneral, relevantFiles, type Match, wordIndex, wordsIn } from "./relevant.ts";
import { isSecretFile } from "./secrets.ts";
import { isNoPage } from "./showing.ts";
import { asksForStart } from "./starting.ts";
import { diagramOf, type Answer, type Stop } from "./tour.ts";
import type { CodeSymbol, RepoFile, RepoMap } from "./types.ts";
import { howUsed, usageOf } from "./usage.ts";
import { count, isReadme, nameOfFile, namesOfFiles } from "./words.ts";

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
  const toRun = good.some((m) => m.helps), start = toRun ? undefined : asksForStart(map, question);
  // Someone who wants to begin gets a first tour, and so does everyone who asks where a book starts.
  if (start && (start.kind === "reading" || !good.length || wordIndex(map).toRead)) return { ...highlightsTour(map), question };
  if (!good.length && asksForLogin(question)) {
    return { question, text: "No file or function on this map is named after logging in, so there may be no login here.", stops: [], diagram: null, by: "search" };
  }
  // "How does this work?" names nothing in particular, so show the most important places.
  if (!good.length && isGeneral(question)) return { ...highlightsTour(map), question };
  // What the question calls by its name comes first. That's what someone wants to see.
  const called = good.filter((m) => m.called);
  const opens = toRun || good.some((m) => m.starts), middle = called.length || opens ? undefined : (inBetween(map, good.map((m) => m.file)) ?? onTheServer(map, good));
  const others = [...good.filter((m) => !m.called).map((m) => m.file), ...(middle ? [middle.file] : [])], byUse = inOrderOfUse(map, others);
  const matches = new Map(good.map((m) => [m.file.path, m]));
  const bestFirst = !called.length && ASKS_FOR_A_PLACE.test(question) && good[0]?.score > (matches.get(byUse[0]?.path)?.score ?? 0) * CLEARLY_BETTER;
  const ordered = [...called.map((m) => m.file), ...(bestFirst || opens ? others : byUse)];
  const isByJob = good.some((m) => m.does);
  const job = good.every((m) => m.does) ? good[0]?.job : undefined;
  const fits = (one: boolean) => (job ? `here ${one ? "has" : "have"} to do with ${job}` : isByJob ? `${one ? "fits" : "fit"} your question` : `${one ? "matches" : "match"} your question by name`);
  const names = namesOfFiles(ordered.map((f) => f.path), map.files);
  // Flask handles no payments, but one of its tests is about an "order". A test only checks what other code does.
  const onlyTests = !called.length && !ABOUT_TESTING.test(question) && good.length > 0 && good.every((m) => isTest(m.file.path));
  const asking = askingFor(map, ordered), nameOf = (f: RepoFile) => names.get(f.path)!;
  const why = (file: RepoFile) => (file === middle?.file ? middle.why(nameOf) : matches.get(file.path)!.does ?? asking.get(file)?.(nameOf) ?? found(matches.get(file.path)!.words));
  const captionOf = (file: RepoFile) => {
    const all = facts(file, map, askedPieces(map, question, file), file === middle?.file ? "" : matches.get(file.path)!.does);
    // How long a list of packages is says nothing to someone who wants to run the project.
    const says = toRun ? all.replace(/^It has [\d,]+ lines?\.\s*/, "") : all;
    // "It answers requests to the server: orders." says it already.
    if (says.startsWith(why(file).slice(0, -1))) return says;
    const called = why(file) === "It's a page." ? asInTheList(file, map) : undefined; // It's the page "Our pies".
    return `${called?.startsWith("It's the page \"") ? called : why(file)} ${says}`.trim();
  };
  const stops = ordered.map((file): Stop => ({ path: file.path, title: names.get(file.path)!, caption: [captionOf(file), whereElse(map, file)].filter(Boolean).join(" ") }));
  return {
    question,
    text: toRun
      ? aboutRunning(good, nameOf)
      : opens
      ? aboutStart(good, nameOf)
      : called.length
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

/** "It starts in index.html in the browser and in server.js on the server. The other stops show what opens after that." */
function aboutStart(good: Match[], nameOf: (file: RepoFile) => string): string {
  const first = good.filter((m) => m.starts), at = { browser: " in the browser", server: " on the server" };
  const places = first.map(({ file, starts }) => `in ${nameOf(file)}${starts?.side ? at[starts.side] : ""}`);
  const where = first[0].starts?.isGuess ? `No single file starts everything here, so begin with ${nameOf(first[0].file)}` : `It starts ${asList(places)}`;
  const rest = good.length - first.length;
  return `${where}.${rest ? ` The other ${rest === 1 ? "stop shows" : "stops show"} what opens after that.` : ""}`;
}

/** "README.md tells you how. The other stops show what you need for it." */
function aboutRunning(good: Match[], nameOf: (file: RepoFile) => string): string {
  const those = (is: Match["helps"]) => good.filter((m) => m.helps === is).map(({ file }) => nameOf(file));
  const says = those("says"), needs = those("needs"), opens = those("opens");
  if (says.length) return `${asList(says)} ${says.length > 1 ? "tell" : "tells"} you how.${needs.length ? ` The other stops show what you need for it${opens.length ? " and where it starts" : ""}.` : opens.length ? ` It starts in ${asList(opens)}.` : ""}`;
  return `No readme here gives the steps. ${needs.length ? `${needs.length > 1 ? "These files show" : "This file shows"} what it needs${opens.length ? `, and it starts in ${asList(opens)}` : ""}.` : `It starts in ${asList(opens)}.`}`;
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

/** The tests that a first tour can stop at. */
const isTestCode = (f: RepoFile) => f.parsedBy !== "none" && !isSketch(f) && isTest(f.path) && !isStillWithoutTests(f);

/** What the stops of a first tour tell, with only what this tour really has. This is a project that people read: "what it's for, what's in 3 of its folders, and its longest document". */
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

  const door = doorOf(map), start = door?.file;
  // Zod's top folder only has a link to its readme, which lies in "packages/zod". The one in "packages/tsc" says nothing about Zod.
  // And Redux Toolkit's is in "packages/toolkit", with the code. The one in "docs" says how to write the documents.
  const tells = (f: RepoFile) => (isOwnReadme(f, map) ? 3 : beside(f.path) ? 0 : start?.path.startsWith(`${dirOf(f.path)}/`) ? 2 : 1);
  // One deep in the project is about its own folder. Without one at the top, GitHub shows the one in "docs".
  const readmes = map.files.filter(isReadme), isAtTop = readmes.some((f) => depth(f) === 1), isAboutAll = (f: RepoFile) => !start || tells(f) > 1 || (!isAtTop && /^(docs|\.github)\/[^/]+$/i.test(f.path));
  const readme = readmes.filter((f) => !f.starter && isAboutAll(f)).sort((a, b) => tells(b) - tells(a) || depth(a) - depth(b) || a.path.length - b.path.length)[0]; // "readme.md" before "readme_zh-CN.md"
  add(readme, "The welcome sign", `The readme. It says what the project is for${readme?.setsUp ? " and how to run it" : ""}, so start here.`);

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
  const usual = [...scored, { only: undefined, question: ABOUT_TESTS, score: goodMatches(map, ABOUT_TESTS).length ? best(ABOUT_TESTS, (path) => isTest(path) || (wordsIn(path).includes("test") && !onlySoundsLikeATest(path))) : 0 }]
    .filter((q) => q.score > 4)
    .map((q) => ({ ...q, score: q.score * shown(q.question, q.only) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map((q) => q.question);
  const helpers = pluginsIn(map);
  return usual.length < most ? [...usual, ...ownQuestions(map, own.filter(({ file }) => !isTest(file.path) && !helpers(file.path)), most - usual.length)] : usual;
}
