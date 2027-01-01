// Finds the files a question is about, by comparing its words with file, folder and function names.
// No AI involved. It picks what the AI gets to read, and answers by itself when there is no AI.
import { type Answering, answeringFiles } from "./answering.ts";
import { withoutCopies } from "./copies.ts";
import { besideTheCode, isBorrowed, isDrawing, isForATool, isStillWithoutTests, isSupporting, isTest, isUnread, measuresSpeed } from "./files.ts";
import { isAnyTitle } from "./opening.ts";
import { filesWithTests, hasFixedJob } from "./purpose.ts";
import { filesToRead } from "./reading.ts";
import { type Saving, savingFiles } from "./saving.ts";
import { isSecretFile } from "./secrets.ts";
import { toolOf } from "./famous-files.ts";
import { behindThePages, isDrawn, isNoPage, placeInSite, showingOf } from "./showing.ts";
import { savesOf } from "./sql.ts";
import { ABOUT_PLATFORMS, isFromFlutter, setsUpTheApp } from "./platforms.ts";
import { asksToRun, howToRun, type Step } from "./running.ts";
import { asksForStart, type Start, whereItStarts } from "./starting.ts";
import { inOneLanguage, translationsIn } from "./translations.ts";
import type { CodeSymbol, RepoFile, RepoMap } from "./types.ts";
import { cutAtCapitals, cutNamesIn, isReadme, nameOfFile, writtenAs } from "./words.ts";

const SMALL_WORDS = new Set(("a against all an and any are as at be between by can come comes coming could do does doing done each every find for from function functions get gets go goes happen happening happens handle handled handles handling has have how i if in into is it " +
  "its just know like look made make makes me most my need of on one or our out over part place please project right remember code file files app application program repo repository see should show shown " +
  "so some tell than that the their them then there these they thing things this through to up us use used uses using want was way we what when where which who why will with work works would you your").split(" "));

/** People and code often use different words for the same thing. */
const SAME_THING = [
  "login logout signin signup signout auth authentication authenticate session password credential account jwt oauth passport",
  "pay payment payments checkout billing invoice stripe purchase cart order price",
  "save store storage persist database db sql query model models schema migration repository record",
  "request http fetch api endpoint route routes router routing handler controller url",
  "page screen view template render layout html display draw",
  "error errors exception fail failure crash catch retry panic recover recovery",
  "setting settings config configuration option options env preference",
  "test tests testing spec check verify assert",
  "start begin main entry boot bootstrap init launch run cli command index server",
  "send email mail smtp message notify notification",
  "read parse parser decode load import input",
  "write encode serialize export output print format dump",
  "style styles css theme color colour design",
  "cache caching memo store redis",
  "search find filter lookup index",
  "upload download attachment blob stream",
  "compress compression decompress zip unzip gzip archive",
  "delete remove destroy erase",
  "security secure protect protection attack attacks permission permissions role access policy guard csrf cors xss sanitize escape",
  "log logs logger logging trace debug monitor metric",
  "time date schedule cron job queue worker background task",
].map((line) => line.split(" "));

/** People ask how something is sent, and the function is called "send". */
const PAST = new Map(Object.entries({
  sent: "send", built: "build", written: "write", wrote: "write", kept: "keep", caught: "catch", thrown: "throw", threw: "throw",
  chosen: "choose", hidden: "hide", broken: "break", lost: "lose", paid: "pay", bought: "buy", sold: "sell", held: "hold", begun: "begin", began: "begin",
  drawn: "draw", drew: "draw", withdrawn: "withdraw", withdrew: "withdraw", dealt: "deal", taken: "take", took: "take",
}));

/** What can be done with anything, so on their own these words say little about what a question asks. */
const DOING = new Set(["add", "change", "create", "delete", "edit", "insert", "remove", "update"].map((w) => w.replace(/e$/, "")));
/** "CreateAccountForm.tsx" is where a new user comes from, though it doesn't say so. */
const NEW_USER = ["account", "regist", "signup"];

const LOG_IN = /(?<![a-z])(sign|log)(?:s|(?<=sign)ed|g?ing)?[-_ ](in|up|on(?![-_ ](?!model|user|view|page|form|request|button|control|partial|screen))|out|off)(?![a-z])/g;

/**
 * "parseRequestBody" → "parse request body". GitHub is one word, though it's written like two. "logIn" and "signIn" are about
 * logging in, but "logInfo", "logOnError" and "signedPower" aren't, and "isLoggedIn" only looks. And a "media query" asks how wide the screen is, and no database.
 */
const spaced = (name: string) =>
  cutAtCapitals(name.replace(/Git(Hub|Lab)|(Java|Type)Script|YouTube/g, (brand) => brand[0] + brand.slice(1).toLowerCase())).toLowerCase()
    .replace(LOG_IN, (_, verb: string, way: string) => `${verb}${({ on: "in", off: "out" })[way] ?? way}`)
    .replace(/\bmedia([-_ ]?)quer(y|ies)\b/g, "media mediaquery");

/** "parseRequestBody" → ["pars", "request", "body"]. Endings go, so "routes" and "routing" are the same word. "PayPal" is "pay", "pal" and "paypal". */
export function wordsIn(text: string): string[] {
  // Not "oauth": the "auth" in it already counts, for every question about logging in.
  return [...wholeWordsIn(text), ...cutNamesIn(spaced(text)).filter((name) => name !== "oauth")].map(stem);
}
const wholeWordsIn = (text: string) => spaced(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** "addToCart" → "add cart": what's left of a name when someone says it in a question. */
const asSaid = (words: string[]) => words.filter((w) => !SMALL_WORDS.has(w) || isUser(w)).map(stem).join(" ");
/** Without their ending, these would be another word: "setting" isn't "set", "stripe" isn't "strip", "cors" isn't "core", an "ordered list" isn't an order, and accounting isn't done with accounts that people log in with. */
const WHOLE = new Map(Object.entries({ setting: "setting", settings: "setting", stripe: "stripe", cors: "cors", role: "role", roles: "role", controller: "controller", controllers: "controller", ordered: "ordered", ordering: "ordered", accounting: "accounting" }));
function stem(written: string): string {
  const whole = WHOLE.get(written);
  if (whole) return whole;
  const word = PAST.get(written) ?? written;
  if (word.length < 4) return word;
  // "cookie" gets a "y" too, or it would be another word than "cookies". And "validator" and "validation" are about "validate".
  const base = word.replace(/(ies|ied|ie)$/, "y").replace(/s$/, "")
    .replace(/(?<=\w{3})err?(ing|ed|er)$/, "er") // "filtered", "transferred" and "renderer" are about "filter", "transfer" and "render"
    .replace(/(ing|ers|er|ed|e|(?<=\w{3}[cst])ion|(?<=\w{3}[st])or)$/, "");
  return (base.length < 3 ? word.replace(/s$/, "") : base).replace(/(?<=\w\w)([bdglmnprt])\1$/, "$1"); // "running" → "runn" → "run", but "added" → "add"
}

/** With one of these in a question, in any form, someone wants to see the tests, examples or documents. "How is it tested?" does. */
const BESIDE_THE_CODE = new Set(["test", "benchmark", "example", "docs", "documentation"].map(stem));

/** What people fill in on GitHub. "How are requests handled?" isn't about "PULL_REQUEST_TEMPLATE.md". */
const FORM_ON_GITHUB = /(^|\/)(pull_request_template|issue_template)(\.\w+$|\/|$)/i;
const ABOUT_GITHUB = new Set(["pull", "issue", "contribute", "contributing", "contributor", "template", "github", "bug"].map(stem));

/** Code of an example app, without its own tests, documents and settings. */
const isExample = ({ path, parsedBy }: RepoFile) =>
  parsedBy !== "none" && isSupporting(path) && /(^|\/)(examples?|samples?)\//i.test(path) && !isSupporting(path.replace(/(^|\/)(examples?|samples?)(?=\/)/gi, "$1"));
/** The AI reads 6 files, so with 3 examples there's always room for the project's own code. */
const MOST_EXAMPLES = 3;

/** The two sides of a website: what runs in the browser, and what runs on the server. In Next.js, the server has "app/api" and every "route.ts". */
const SIDES = {
  server: /^((apps|packages)\/)?(back-?end|server|api)\/|^(src\/)?(app|pages)\/(api\/.+|(.+\/)?route)\.[jt]sx?$/i,
  browser: /^((apps|packages)\/)?(front-?end|client|web|webapp|mobile)\/|^(src\/)?(app|pages|components)\/.+\.[jt]sx?$/i,
};
type Side = keyof typeof SIDES;
const sideByFolder = (path: string): Side | undefined => (SIDES.server.test(path) ? "server" : SIDES.browser.test(path) ? "browser" : undefined);

/**
 * Many projects keep their server in "routes/" or "leads/", which says nothing about sides. The requests do: what a page asks is
 * the server, and so is all that leads to it or that it uses. The asking page has the browser's side around it in the same way.
 */
function sidesByRequests(map: RepoMap) {
  // "cypress.config.ts" asks the server as well, but it's no page.
  const asks = map.edges.filter((e) => e.asks && !isTest(e.from) && !/[.]config[.]\w+$/.test(e.from));
  const uses = new Map<string, string[]>(), usedBy = new Map<string, string[]>(), both = new Map<string, string[]>();
  const add = (roads: Map<string, string[]>, from: string, to: string) => void (roads.get(from)?.push(to) ?? roads.set(from, [to]));
  const addBoth = (from: string, to: string) => (add(both, from, to), add(both, to, from));
  if (asks.length) for (const { from, to, type } of map.edges) {
    if (type !== "import" || isTest(from) || isTest(to)) continue;
    add(uses, from, to);
    add(usedBy, to, from);
    addBoth(from, to);
  }
  for (const { from, to } of asks) addBoth(from, to);
  const follow = (starts: Iterable<string>, roads: Map<string, string[]>) => {
    const all = new Set(starts);
    for (const path of all) for (const next of roads.get(path) ?? []) all.add(next); // a Set also visits what's added on the way
    return all;
  };
  const around = (starts: string[]) => follow(follow(starts, usedBy), uses);
  const browser = around(asks.map((e) => e.from)), server = around(asks.map((e) => e.to));
  // What both of them use, such as "utils.ts", is on neither side.
  const sides = new Map<string, Side>();
  for (const path of browser) if (!server.has(path)) sides.set(path, "browser");
  for (const path of server) if (!browser.has(path)) sides.set(path, "server");
  // In a collection of lessons, the page of one has nothing to do with the server of another.
  const programs = new Map<string, number>();
  for (const [i, { from }] of asks.entries()) if (!programs.has(from)) for (const path of follow([from], both)) programs.set(path, i);
  return { sides, isTogether: (one: RepoFile, other: RepoFile) => programs.get(one.path) === programs.get(other.path) };
}
/** "Which pages are there?" and "What does the server do?" are about one side. */
const ABOUT_ONE_SIDE = /\b(back-?end|server|api|database|front-?end|client|browser|page|screen|button|style|colou?r|theme)s?\b/i;
/** The browser only sends a request. How it's handled is up to the server. */
const ABOUT_REQUESTS = /\b(request|route|router|endpoint)s?\b/i;
/** Words of a question that asks for the server itself: "How are API requests handled?" In "How does a help request reach the dashboard?" the request is something else. */
const ONLY_REQUESTS = new Set(["request", "route", "router", "endpoint", "api", "http", "server", "answer", "process"].map((w) => stem(w)));

/** What a file gets at least for answering requests, when someone asks about those: about as much as for the word "controller" in its name. */
const FOR_ANSWERING = 8;
/** And for saving data. That's worth more, because a package for databases is no coincidence. */
const FOR_SAVING = 12;

/** "How is data saved?" and "Where is the database?" ask for what saves it. "How is a story saved?" is about stories, and "Where is the store?" about a shop. */
const ABOUT_SAVING = /\b(data|information|database|db|saved|saving|stored|storing|persist\w*)\b/i;
const ONLY_SAVING = new Set(["data", "information", "database", "db", "save", "store", "storage", "persist", "persistence", "keep"].map((w) => stem(w)));

/** "How are pages shown?" and "Which screens are there?" ask for what people see. */
const ABOUT_PAGES = new Set(["page", "screen", "view", "template", "layout", "website", "site"].map((w) => stem(w)));

/** "Where are the settings?" asks for the project's own, and not for those of the tools that check, test or pack its code. What builds the whole site says a bit more about it. */
const ABOUT_SETTINGS = new Set(["setting", "config", "configuration", "configure", "option", "preference", "environment", "env"].map((w) => stem(w)));
const BUILDS_THE_SITE = /^(next|nuxt|astro|svelte|gatsby|remix|angular|vue|eleventy|docusaurus|vitepress|ember|quasar|nitro)$/;
const OF_A_TOOL = /^settings\.gradle|^(ts|js)config\b|[-.]config\.cmake|^(release-drafter|dependabot|renovate)|^\.(pre-commit|golangci)|^\.editorconfig$/i;
/** ".vscode/settings.json" and ".github/labels.yml" are for the people who work on the project, and what they use. */
const FOR_THE_MAKERS = /(^|\/)\.(vscode|idea|github|gitlab|circleci|devcontainer|husky|storybook)\//i;

/** An answer shows this many files, and the AI reads as many. */
const SHOWN = 6;
/** What the file gets where the project starts. All that open after it get a little less, and are shown too. */
const FOR_STARTING = 20;
/** And the files where a phone app is set up, when someone asks for settings. A file with "settings" in its name gets far more. */
const FOR_SET_UP = 2;
/** So many of those are kept for the side that would be missing. */
const FOR_OTHER_SIDE = 2;

/** How much settings tell about the project itself. */
function aboutTheProject({ path, language, symbols }: RepoFile): number {
  // "postcss-config.js" is the same as "postcss.config.js".
  const name = nameOfFile(path), tool = toolOf(name.replace(/-(?=config\.)/, "."));
  if (tool) return BUILDS_THE_SITE.test(tool) ? 0.5 : 0.1;
  if (OF_A_TOOL.test(name) || FOR_THE_MAKERS.test(path) || isForATool(path)) return 0.1;
  // "setting-dates-via-git-hooks.md" is a story on a blog, and "env.d.ts" only tells TypeScript what there is.
  if (/^(markdown|mdx)$/.test(language) || /\.d\.[cm]?ts$/.test(name)) return 0.3;
  // "types/config.ts" says what settings look like, and "config.ts" what they are.
  const types = symbols?.filter((s) => s.kind === "type").length;
  return types && types > symbols!.length * 0.75 ? 0.7 : 1;
}

export interface Match {
  file: RepoFile;
  score: number;
  /** The words from the question that led here. */
  words: string[];
  /** False when only other words for the same thing led here, such as "session" for "login". */
  exact: boolean;
  /** The name from the question that this file has, or something in it: "useCart" or "cart/total.ts". */
  called?: string;
  /** What this file does for what the question is about, such as requests or pages: "It answers requests." */
  does?: string;
  /** What all such files have to do with. */
  job?: "answering requests" | "saving data" | "what people see" | "testing";
  /** Set when the project starts in this file. */
  starts?: Pick<Start, "isGuess" | "side">;
  /** Set when someone wants to run the project: what this file does for that. */
  helps?: Step["is"];
}

/** "a user", "the new user", "users" */
const USER = "((a|an|the|new|other|every|each|all|some|another|one) )*users?";
/** "How is a user created?" and "Who can delete users?" are about the user as well as about creating and deleting. */
const DONE_TO_USERS = new RegExp(`\\busers? (gets? )?(added|banned|blocked|created|deleted|edited|found|invited|made|registered|removed|saved|stored|updated)\\b|\\b(add|ban|block|creat|delet|edit|find|invit|mak|register|remov|sav|stor|updat)(e|s|es|n?ing)? ${USER}\\b`, "i");
/** "How does a user pay?" and "How is a user notified?" are about paying and notifying. The user only does it, or gets it. */
const USERS_TAKE_PART = new RegExp([
  `\\b(do|does|did|can|could|may|must|should|will|would|when|if|while|once|after|before|how|where|lets?|to|by|as) ${USER}\\b(?! (works?|have(?! to))\\b)`,
  `\\busers? (being |not |already )?(?!feed|seed|embed)\\w+ed\\b`,
  "\\buser[ -](interface|experience|friendly|guide|manual|input|agent)",
].join("|"), "i");

const isUser = (word: string) => word === "user" || word === "users";

/** The words in a question that could be in a name. "staffLogin" gives "staff" and "login" too, unless that word is `known` as it is. */
function askedWords(question: string, known?: (word: string) => boolean): string[] {
  const asked = saidWords(question, known), others = asked.filter((w) => !isUser(w));
  // "What does this do for users?" is about the whole project.
  const aboutUsers = DONE_TO_USERS.test(question) || !(USERS_TAKE_PART.test(question) || (!others.length && new RegExp(`\\bfor ${USER}\\b`, "i").test(question)));
  return aboutUsers ? asked : others;
}

/** The same, and always with the user in it. */
function saidWords(question: string, known: (word: string) => boolean = () => false): string[] {
  const plain = question.replace(/\b(log|sign)(s|ged|ging|ed|ing)?[ -](in|on|out|up)\b/gi, "login"); // "logged in" isn't about logs
  const words = plain.split(/[^\p{L}\p{N}]+/u).flatMap((written) => {
    const word = written.toLowerCase();
    return known(word) ? [word] : [word, ...spaced(writtenAs(word) ?? written).split(" ").filter((part) => part !== "id")];
  });
  // "How is a cookie set?" is about cookies. "set" stands in front of too many names to say anything.
  return [...new Set(words.filter((w) => w.length > 1 && w !== "set" && w !== "sets" && !SMALL_WORDS.has(w)))];
}

/** What a question calls by its name in the code: "useCart", "total()", "cart/total.ts", ".gitignore", "Cart.total" or "App\Cart". "YouTube" is only a name. */
function codeNames(question: string): string[] {
  const names = question.matchAll(/(\.?[\p{L}\p{N}_$]+(?:(?:[./\\-]|::)[\p{L}\p{N}_$]+)*)(\(\))?/gu);
  return [...new Set(Array.from(names).filter(([, name, call]) => call || (!writtenAs(name) && /[\p{Ll}\p{N}]\p{Lu}|[_./\\:-]/u.test(name))).map(([, name]) => name))];
}

/**
 * Files that a question says the name of, and nothing else: "Where is the token service?" is about "token.service.js", and
 * "How does the story model work?" about "models/story.rb". One word isn't enough: "Where are the settings?" is about more
 * than the file "settings.py".
 */
function saidByName(known: WordIndex["known"], words: string[]): RepoFile[] {
  const said = asSaid(words);
  if (!said.includes(" ")) return [];
  return known.filter(({ title, folder }) => title && (said === title || (folder && (said === `${title} ${folder}` || said === `${folder} ${title}`)))).map((k) => k.file);
}

/** True when a file has this name, or something with this name in it. */
function hasName({ path, symbols = [] }: RepoFile, name: string): boolean {
  const wanted = name.toLowerCase();
  const end = `/${wanted.replace(/\\/g, "/")}`;
  const whole = `/${path.toLowerCase()}`;
  if (whole.endsWith(end) || whole.replace(/\.[^./]+$/, "").endsWith(end)) return true;
  return symbols.some((s) => isCalled(s, name));
}
/** "total", "Cart.total" and "Cart::total" are all names for `total` in the class Cart. */
function isCalled(piece: CodeSymbol, name: string): boolean {
  const wanted = name.toLowerCase().replace(/::/g, ".");
  return piece.name.toLowerCase() === wanted || (!!piece.in && `${piece.in}.${piece.name}`.toLowerCase() === wanted);
}

/** "How does logging in work?" and "Is there a login?" */
export const asksForLogin = (question: string) => askedWords(question).length > 0 && askedWords(question).every((word) => stem(word) === "login");
/** What people say with "tests" when they mean all of them: "Does it have unit tests?", "How do I run the test suite?" */
const WITH_TESTS = new Set(["unit", "integration", "e2e", "end", "automated", "suite", "suites", "coverage", "run", "running", "exist"]);
/** "How is it tested?" and "Where are the tests?", but not "How is the cart tested?" */
export const asksForTests = (question: string) => {
  const asked = askedWords(question);
  return asked.some((word) => stem(word) === "test") && asked.every((word) => stem(word) === "test" || WITH_TESTS.has(word));
};
/** True for questions about the whole project, such as "How does this work?" */
export const isGeneral = (question: string) => askedWords(question).length === 0;

export interface WordIndex {
  files: RepoFile[];
  /** `title` and `folder` are the file's name and its folder's, the way people say them. `heading` has the words of a document's own title. */
  known: { file: RepoFile; name: Set<string>; heading: Set<string>; title: string; folder: string; folders: Set<string>; inside: Map<string, number> }[];
  /** How many files each word is in. */
  common: Map<string, number>;
  /** How many documents have it in their title. */
  inTitles: Map<string, number>;
  /** In a book or a guide: the documents, which are what a question is about. */
  toRead?: Set<string>;
  /** In a project with code for the browser and code for the server: which of them a file belongs to. */
  sideOf?: (file: RepoFile) => Side | undefined;
  /** Whether two files are parts of one website. */
  isTogether?: (one: RepoFile, other: RepoFile) => boolean;
  /** The files that have a part in answering requests. */
  answering: Map<string, Answering>;
  /** The files that have a part in saving data. */
  saving: Map<string, Saving>;
}
const indexes = new WeakMap<RepoMap, WordIndex>();
const IN_THE_DATABASE = { "adds to": "add", changes: "update", "deletes from": "delete" };

/**
 * The words in every file's name, folders and functions. Made once per map: the search box tries 11 example
 * questions when a city opens, and making it for each one froze the page for seconds on a big project.
 */
export function wordIndex(map: RepoMap): WordIndex {
  const made = indexes.get(map);
  if (made) return made;
  const files = map.files.filter((f) => !isUnread(f) && !isSecretFile(f.path));
  const known = files.map((file) => {
    const parts = file.path.split("/");
    const title = parts.pop()!.replace(/\.[^.]+$/, ""), whole = wholeWordsIn(title), name = wordsIn(title);
    // "compress/index.ts" is the file about compressing. Its folder says so, unless that's called after the whole project.
    const folder = parts.at(-1) ?? "";
    // And "settings/base.py" has the settings that hold everywhere.
    const forFolder = (/^(index|mod|init)$/.test(name.join(" ")) || (/^(base|common|defaults?)$/i.test(title) && /^(settings|configs?)$/i.test(folder))) && folder.toLowerCase() !== map.repo.name.toLowerCase();
    if (forFolder) name.push(...wordsIn(folder));
    const said = [asSaid(forFolder ? wholeWordsIn(folder) : whole), asSaid(wholeWordsIn(parts.at(forFolder ? -2 : -1) ?? ""))];
    const inside = new Map<string, number>();
    for (const s of file.symbols ?? []) for (const w of wordsIn(s.name)) inside.set(w, (inside.get(w) ?? 0) + 1);
    // A page in plain PHP has no functions with a name, and a window can be called "Form3". What it writes in the database says what it does: add a user, change an order.
    // The table "user_groups" is about groups.
    const saves = savesOf(file);
    if (saves) for (const w of [IN_THE_DATABASE[saves.how], ...saves.tables.map((table) => table.replace(/^tbl_?/i, ""))].flatMap((name) => wordsIn(name).slice(-1))) inside.set(w, (inside.get(w) ?? 0) + 1);
    if (file.web?.login) for (const w of ["login", "password"]) inside.set(w, (inside.get(w) ?? 0) + 8);
    // "ch7.md" says nothing, and its title "Using Closures" does. A readme or a list of changes only has the project's name there.
    const hasTitle = /^(markdown|notebook)$/.test(file.language) && !!file.about && !isAnyTitle(file.about) && !isReadme(file) && !hasFixedJob(file) && !FORM_ON_GITHUB.test(file.path);
    const heading = new Set(hasTitle ? wordsIn(file.about!) : []);
    return { file, name: new Set(name), heading, title: said[0], folder: said[1], folders: new Set(parts.flatMap(wordsIn)), inside };
  });
  // A word that's everywhere says little: "flask" in the flask project, for example.
  const common = new Map<string, number>();
  for (const k of known) for (const w of new Set([...k.name, ...k.folders, ...k.inside.keys()])) common.set(w, (common.get(w) ?? 0) + 1);
  const inTitles = new Map<string, number>();
  for (const k of known) for (const w of k.heading) inTitles.set(w, (inTitles.get(w) ?? 0) + 1);
  const code = files.filter((f) => f.parsedBy !== "none" && !isSupporting(f.path)), sides = sidesOf(map, code);
  const reading = filesToRead(map, code), toRead = reading?.kind === "document" ? new Set(reading.all.map((f) => f.path)) : undefined;
  const index: WordIndex = { files, known, common, inTitles, toRead, ...sides, answering: answeringFiles(map, (file) => sides.sideOf?.(file) === "browser"), saving: savingFiles(map) };
  indexes.set(map, index);
  return index;
}

/** An asked word, plus weaker matches for words that mean the same. */
function sameWords(word: string): Map<string, number> {
  const same = new Map<string, number>([[stem(word), 1]]);
  if (/^e?mails?$/.test(word)) same.set("mail", 1).set("email", 1); // one word, written in two ways
  for (const group of SAME_THING) if (group.some((g) => stem(g) === stem(word))) for (const g of group) if (!same.has(stem(g))) same.set(stem(g), 0.45);
  return same;
}

/**
 * The pieces inside a file that a question is about, in the order of the file: "resetPassword" for "How does a password reset work?".
 * Only those that fit best, so "forgotPassword" isn't one of them, and each name once. A function says more than
 * the description of what goes into it, so "LoginForm" comes without "LoginFormProps".
 */
export function askedPieces(map: RepoMap, question: string, file: RepoFile): CodeSymbol[] {
  const pieces = (file.symbols ?? []).filter((s, i, all) => all.findIndex((other) => other.name === s.name) === i);
  const names = codeNames(question);
  const called = pieces.filter((s) => names.some((name) => isCalled(s, name)));
  if (called.length) return called;
  const { common } = wordIndex(map);
  const wanted = askedWords(question, (word) => common.has(stem(word))).map(sameWords);
  const scored = pieces.map((piece) => {
    const own = new Set(wordsIn(piece.name)), around = new Set(wordsIn(piece.in ?? ""));
    // "create" in a class "OrderService" is about creating an order.
    const fits = (words: Set<string>, same: Map<string, number>) => Math.max(0, ...Array.from(same, ([w, weight]) => (words.has(w) ? weight : 0)));
    const inName = wanted.reduce((sum, same) => sum + fits(own, same), 0);
    return { piece, score: inName && inName + wanted.reduce((sum, same) => sum + (fits(own, same) ? 0 : fits(around, same) / 2), 0) };
  });
  const top = Math.max(0, ...scored.map((s) => s.score));
  const best = top ? scored.filter((s) => s.score === top).map((s) => s.piece) : [];
  const doing = best.filter((s) => s.kind !== "type");
  return doing.length ? doing : best;
}

/** Nobody wrote a test for this project yet. There's only the sample that came with Laravel, or with Flutter. */
export const hasOnlySampleTests = (map: RepoMap) => map.files.some((f) => f.starter && isTest(f.path)) && !filesWithTests(map).length;

/** In a project without tests that we know, these still say how it's tested: "test.c" at the top, "run-tests.sh", "docs/TESTING.md" and GitHub's "test.yml". */
const ABOUT_ITS_TESTS = /^((scripts?|tools?|bin|ci)\/)?(run[-_]?)?(all[-_]?)?tests?\.(sh|bat|cmd|ps1|c|cc|cpp|html?)$|(^|\/)(how[-_]to[-_]test|testing([-_]guide)?)\.(mdx?|rst|adoc|txt)$|^\.github\/workflows\/[^/]*(?<![a-z])tests?(?![a-z])[^/]*\.ya?ml$/i;

/**
 * "How is it tested?" for a project without files of tests. A box that someone can check, a patient's "lab_test.php" and
 * "checkFileType" would all match, and say nothing about it. In Rust the tests can stand in the code itself.
 */
function withoutTestFiles(map: RepoMap, question: string): Match[] {
  const inside = map.files.filter((f) => f.tests && !isSupporting(f.path) && !f.made && !f.library).sort((a, b) => b.importedBy - a.importedBy || b.lines - a.lines);
  if (inside.length) return inside.slice(0, SHOWN).map((file) => ({ file, score: 1, words: [], exact: true, does: "Its own tests are in the same file.", job: "testing" }));
  return relevantFiles(map, question, map.files.length).filter(({ file: { path } }) => isTest(path) || ABOUT_ITS_TESTS.test(path)).slice(0, SHOWN);
}

/**
 * The matches that are worth showing. "LoginScreen.jsx" fits "How does logging in work?" so well that "authMiddleware.js"
 * looks poor beside it, but the password is checked on the server. So a side with hardly any files is compared with its own best.
 */
export function goodMatches(map: RepoMap, question: string): Match[] {
  // "TestCase.php" and "jest-e2e.json" get tests ready. Without tests they would be a wrong answer.
  if (asksForTests(question) && hasOnlySampleTests(map)) return [];
  if (asksForTests(question) && !filesWithTests(map).length) return withoutTestFiles(map, question);
  const matches = relevantFiles(map, question, SHOWN);
  if (matches.some((m) => m.starts || m.helps)) return matches;
  const good = matches.filter((m) => m.score >= matches[0].score * 0.3);
  const other = otherSide(map, question, good, matches, FOR_OTHER_SIDE);
  return matches.filter((m) => good.includes(m) || other.includes(m));
}

function sidesOf(map: RepoMap, code: RepoFile[]): Pick<WordIndex, "sideOf" | "isTogether"> {
  const hasBoth = (sideOf: (file: RepoFile) => Side | undefined, enough: number) => (["server", "browser"] as const).every((side) => code.filter((f) => sideOf(f) === side).length >= enough);
  const byFolder = ({ path }: RepoFile) => sideByFolder(path);
  if (hasBoth(byFolder, 3)) return { sideOf: byFolder };
  const { sides, isTogether } = sidesByRequests(map), byRequests = ({ path }: RepoFile) => sides.get(path);
  return hasBoth(byRequests, 1) ? { sideOf: byRequests, isTogether } : {};
}

/** The best files of the side that `shown` has fewer than `enough` of, in a project with two sides. Empty when that side has hardly anything to say. */
function otherSide(map: RepoMap, question: string, shown: Match[], all: Match[], enough = 1): Match[] {
  const { sideOf, isTogether = () => true } = wordIndex(map);
  // "packages/shared/src/api/help.ts" is about both sides: it says what they send each other.
  const isShared = (file: RepoFile) => !sideOf?.(file) && file.parsedBy !== "none" && /(^|\/)(shared|common)\//i.test(file.path);
  if (!sideOf || !shown.length || shown.some((m) => m.called || isShared(m.file)) || ABOUT_ONE_SIDE.test(question)) return [];
  const has = (side: Side) => shown.filter((m) => sideOf(m.file) === side).length;
  const side = has("server") < has("browser") ? "server" : "browser";
  if (has("server") === has("browser") || has(side) >= enough || (side === "browser" && ABOUT_REQUESTS.test(question))) return [];
  // "How is a user created?" isn't about "goalService.js", where a goal is created.
  // Most of the files say what it's about. In "How are products loaded?" the best one can be "Loader.js".
  const times = new Map<string, number>();
  for (const w of shown.flatMap((m) => m.words)) times.set(w, (times.get(w) ?? 0) + 1);
  const things = [...times.keys()].filter((w) => !DOING.has(stem(w))), words = things.length ? things : [...times.keys()];
  const most = Math.max(...words.map((w) => times.get(w)!)), about = words.filter((w) => times.get(w)! >= most / 2);
  const there = all.filter((m) => sideOf(m.file) === side && m.words.some((w) => about.includes(w)) && isTogether(shown[0].file, m.file));
  if (!there.length || there[0].score < all[0].score * 0.2) return [];
  return there.filter((m) => m.score >= there[0].score * 0.3);
}

const ABOUT_LOOKS = new Set(["css", "style", "stylesheet", "scss", "sass", "look", "design", "theme", "colour", "color", "font", "layout", "dark", "light", "animation", "responsive", "button", "spacing"].map(stem));
/** These can be about logging in, but just as well about an auction, a bank or a connection that stays open. */
const MAYBE_LOGIN = ["session", "account", "credential"].map(stem);
/** A function with such a name logs someone in: "login", "signInWithGoogle", "handleLogin". "getLogin" asks for a name, and "isSignedIn" only looks. */
const LOGS_IN = /^_*((do|post|handle|perform|try|attempt|process|api|user|admin|customer|student)_?)?(log_?(in|on)|sign_?in|authenticate)(_?(user|admin|customer|student|async|action|post|with_?\w{1,40}))?$/i;
/** Devices and examples have an "authenticate" too, so that one only counts in a file about people or logging in. */
const ABOUT_PEOPLE = /auth|log_?[io]n|sign_?in|user|account|session|member|passport/i;
/** All of "UserSignIn.vue" is one part of the screen, and its name is the name of that part. */
const logsIn = ({ path, symbols = [] }: RepoFile) =>
  LOGS_IN.test(/([^/.]+)[.](vue|svelte|astro)$/.exec(path)?.[1] ?? "") ||
  symbols.some((s) => (s.kind === "function" || s.kind === "method") && LOGS_IN.test(s.name) && (!/authenticate/i.test(s.name) || ABOUT_PEOPLE.test(path)));
const ABOUT_LOGIN = new Set(["login", "logon", "signin", "auth", "authentication", "authenticate"].map(stem));
/** Of the points of the best match. */
const FOR_LOGGING_IN = 0.65;
const SIGNING_UP = /\bsign(s|ed|ing)?[ -]?up\b|\bregist/i;
const LOGGING_OUT = /\b(log|sign)(g?ing|ged|ned|s)?[ -]?out\b/i;

export function relevantFiles(map: RepoMap, question: string, limit = 8, withTitles = !!wordIndex(map).toRead): Match[] {
  const { files, known: all, common, inTitles, toRead, answering, saving, sideOf, isTogether } = wordIndex(map);
  const steps = !toRead && asksToRun(map, question) ? howToRun(map, sideOf, isTogether) : [];
  if (steps.length) return steps.slice(0, limit).map(({ file, why, is }, i) => ({ file, score: FOR_STARTING - i, words: [], exact: true, does: why, helps: is }));
  const start = toRead ? undefined : asksForStart(map, question);
  // Without one that answers requests, "Where does the server start?" is about something else.
  if (start && !(start.kind === "first" && start.side === "server" && !sideOf && !answering.size)) {
    const opens = whereItStarts(map, start, SHOWN, sideOf, isTogether);
    if (opens.length) return opens.slice(0, limit).map(({ file, why, isFirst, isGuess, side }, i) => ({ file, score: FOR_STARTING - i, words: [], exact: true, does: why, ...(isFirst ? { starts: { isGuess, side } } : {}) }));
  }
  // Django wants an empty "__init__.py" in every folder. There's nothing to see in it, unless someone asks for it by its name.
  const known = all.filter(({ file }) => file.bytes || isUnread(file));
  const asked = askedWords(question, (word) => common.has(stem(word)));
  const names = codeNames(question);
  if (!asked.length && !names.length) return [];
  const wanted = asked.map((word) => ({ word, same: sameWords(word) }));
  // "AuctionSession" and "accounts.py" have to do with logging in only when something else here has. A test can log in to another site.
  const logins = wanted.filter(({ same }) => same.has("login"));
  const isAboutLogin = (names: Set<string> | Map<string, unknown>) => Array.from(logins[0].same.keys()).some((w) => !MAYBE_LOGIN.includes(w) && names.has(w));
  if (logins.length && !known.some((k) => !isTest(k.file.path) && (isAboutLogin(k.name) || isAboutLogin(k.folders) || isAboutLogin(k.inside)))) for (const { word, same } of logins) MAYBE_LOGIN.forEach((w) => w !== stem(word) && same.delete(w));

  // "auth" is the word "authentication" itself, only shorter. The project's own name is in many paths and says nothing.
  const ownName = new Set(wordsIn(map.repo.name));
  const itself = (asked: string, w: string) => (asked.startsWith(w) || w.startsWith(asked)) && !ownName.has(asked);

  const rarity = (w: string) => Math.log(1 + files.length / (1 + (common.get(w) ?? inTitles.get(w) ?? 0)));

  const aboutTests = asked.some((w) => BESIDE_THE_CODE.has(stem(w)));
  const tests = asked.some((w) => stem(w) === "test") ? new Set(filesWithTests(map)) : undefined;
  const aboutGitHub = asked.some((w) => ABOUT_GITHUB.has(stem(w)));
  const aboutDatabase = asked.some((w) => /^(migrat|database|db$|schema|table|column)/.test(w));
  // "AddUserCommand.php" says nothing about how a comment is added.
  const isDoing = (word: string) => DOING.has(stem(word));
  const aboutUsers = asked.some(isUser);
  const aboutLogin = wanted.some(({ same }) => same.has("login")), goesOut = LOGGING_OUT.test(question);
  const aboutPasswords = asked.some((w) => /^passw/.test(w)), aboutLooks = asked.some((w) => ABOUT_LOOKS.has(stem(w)));
  const aboutRequests = ABOUT_REQUESTS.test(question) && answering.size > 0 && asked.every((w) => ONLY_REQUESTS.has(stem(w)));
  const aboutSaving = ABOUT_SAVING.test(question) && saving.size > 0 && asked.length > 0 && asked.every((w) => ONLY_SAVING.has(stem(w)));
  const aboutSettings = asked.length > 0 && asked.every((w) => ABOUT_SETTINGS.has(stem(w)));
  const aboutPlatforms = ABOUT_PLATFORMS.test(question), hasFlutter = files.some((f) => /(^|\/)pubspec\.yaml$/.test(f.path) && !isSupporting(f.path));
  const aboutPages = asked.length > 0 && asked.every((w) => ABOUT_PAGES.has(stem(w)));
  const isBehind = aboutPages ? behindThePages(map, (file) => !isSupporting(file.path)) : () => false;
  const hasThing = wanted.some(({ word, same }) => !isDoing(word) && [...same.keys()].some((w) => common.has(w)));
  const scores = new Map<string, Match>(), translations = translationsIn(map);
  for (const k of known) {
    let score = 0;
    const words: string[] = [];
    let exact = false;
    for (const { word, same } of wanted) {
      let best = 0;
      for (const [w, weight] of same) {
        const place = (k.name.has(w) ? 6 : withTitles && k.heading.has(w) ? 5 : 0) + (k.inside.has(w) ? 2 + Math.log2(k.inside.get(w)!) : 0) + (k.folders.has(w) ? 2 : 0);
        if (!place) continue;
        best = Math.max(best, place * weight * rarity(w));
        if (itself(stem(word), w)) exact = true;
      }
      if (best) words.push(word);
      score += best;
    }
    // "server/app.py" and "LoginServlet.java" answer requests, though nothing in them is called that.
    const answers = aboutRequests ? answering.get(k.file.path) : aboutSaving ? saving.get(k.file.path) : undefined;
    if (answers) {
      // What a file really does with the data says more than "patient_record.php" in its name.
      score = aboutSaving ? FOR_SAVING * answers.tells + Math.min(score, FOR_SAVING) * 0.15 : Math.max(score, FOR_ANSWERING) * answers.tells;
      if (!words.length) words.push(...asked);
    }
    const shows = aboutPages ? showingOf(k.file) : undefined;
    if (shows) {
      score = Math.max(score, shows.tells);
      if (!words.length) words.push(...asked);
    }
    const setUp = aboutSettings && hasFlutter ? setsUpTheApp(k.file.path) : undefined;
    if (setUp) score = Math.max(score, FOR_SET_UP);
    if (setUp && !words.length) words.push(...asked);
    if (!score) continue;
    // "win32_window.cpp" answers requests from Windows, but the app is written in Dart.
    if (!aboutPlatforms && isFromFlutter(k.file)) continue;
    if (aboutSaving && !answers) score *= 0.15;
    if (aboutSettings) score *= aboutTheProject(k.file);
    // All that most of them do is make a package of their folder.
    if (nameOfFile(k.file.path) === "__init__.py" && !k.file.symbols?.length) score *= 0.3;
    if (aboutPages && isNoPage(k.file)) score *= 0.05;
    else if (isBehind(k.file)) score *= 0.25;
    if (hasThing && words.every(isDoing) && !(aboutUsers && NEW_USER.some((w) => k.name.has(w)))) score *= 0.2;
    // "LogoutServlet.java" doesn't say how logging in works, and "LoginServlet.java" not how you log out.
    if (aboutLogin && (goesOut ? ![k.name, k.inside].some((names) => names.has("logout") || names.has("signout")) : k.name.has("logout") || k.name.has("signout"))) score *= 0.3;
    // Nor does the page where you change your password.
    if (aboutLogin && !aboutPasswords && k.name.has("password") && ["reset", "forgot", "change", "update", "edit", "set", "confirm"].some((w) => k.name.has(stem(w)))) score *= 0.5;
    // In a hospital or a shop an account can be about money: "update_payable_account.php".
    if (aboutLogin && k.name.has("account") && !["login", "auth", "session", "password", "user"].some((w) => k.name.has(stem(w)) || k.inside.has(stem(w)))) score *= 0.5;
    // A stylesheet says how the login page looks.
    if (!aboutLooks && /^(css|scss|sass|less|stylus)$/.test(k.file.language)) score *= 0.4;
    // "LoginRequest.php" says what's in a request, and "bad-request.js" what was wrong with it.
    const isOnlyNamedSo = aboutRequests && !answers && !asked.some((w) => stem(w) !== "request" && k.name.has(stem(w)));
    if (isOnlyNamedSo) score *= 0.15;
    score *= 1 + Math.log2(1 + k.file.importedBy) * 0.08;
    if (k.file.parsedBy === "none" && !aboutTests) score *= 0.6;
    if (!aboutGitHub && FORM_ON_GITHUB.test(k.file.path)) score *= 0.1;
    if (translations.has(k.file.path)) score *= 0.3; // a question in another language fits hardly anything else
    // "verify-commit.js" checks something too, and an example can have tests, but the project's own tests show how it's tested.
    // What helps those, or what they compare with, says less than the tests themselves, so these come a little forward.
    if (tests) {
      const isBeside = !isTest(k.file.path) || /(^|\/)(examples?|samples?|docs?)\//i.test(k.file.path) || measuresSpeed(k.file.path);
      if (tests.size) score *= tests.has(k.file) ? 1.1 : isBeside ? 0.3 : 0.4;
      else if (isBeside) score *= 0.5;
    }
    // Django writes an empty "tests.py" for every new app. The AI can read a sample, and say that there's nothing else.
    if (tests && isStillWithoutTests(k.file) && !(k.file.starter && !tests.size && asksForTests(question))) continue;
    // A tool wrote "user_service.pb.go" from what people wrote in "user_service.proto", and the work is done in "user_service.go".
    if (k.file.made) score *= 0.4;
    // "add_submitter_to_stories.rb" once changed the database. How a story is submitted is in the code that does it.
    if (!aboutDatabase && /(^|[/_-])(migrations?|migrate)\//i.test(k.file.path)) score *= 0.4;
    scores.set(k.file.path, { file: k.file, score, words, exact, ...(answers ? { does: answers.does, job: aboutSaving ? "saving data" : "answering requests" } : shows ? { does: shows.does, job: "what people see" } : setUp && { does: setUp }) });
  }

  // Files next to a good match often matter too, so let some of the score travel along the roads.
  const best = [...scores.values()].sort((a, b) => b.score - a.score).slice(0, 4);
  for (const { file, score } of best) {
    for (const e of map.edges) {
      const other = e.from === file.path ? e.to : e.to === file.path ? e.from : null;
      const match = other && other !== file.path ? scores.get(other) : undefined;
      if (match && !(aboutRequests && !answering.has(match.file.path)) && !(aboutSaving && !saving.has(match.file.path)) && !(aboutPages && (isNoPage(match.file) || isBehind(match.file)))) match.score += Math.min(score * 0.15, match.score);
    }
  }
  const bestFirst = (a: Match, b: Match) => b.score - a.score || a.file.path.localeCompare(b.file.path);
  // Tests and documents use the same words as the code they're about. Show them only when asked, or when there's nothing else.
  const support = asked.some((w) => ["website", "site", "homepage"].includes(w)) ? isSupporting : besideTheCode(map);
  // "LoginFrame.form" is the drawing of the window in "LoginFrame.java", and "build/classes" can hold a copy of it. The code is enough.
  const firstName = (path: string) => nameOfFile(path).split(".")[0].toLowerCase();
  const written = new Set(files.filter((f) => f.parsedBy !== "none" && !f.made && !support(f.path)).map((f) => firstName(f.path)));
  const again = new Set(files.filter((f) => (isDrawing(f.path) || /\.designer\.(cs|vb)$/i.test(f.path)) && written.has(firstName(f.path))).map((f) => f.path));
  const beside = (path: string) => again.has(path) || (support(path) && !toRead?.has(path)); // the "docs" of a guide are what it's about
  // "login()" in "remote_auth_repository.dart" does the work, and "auth_animated_icon.dart" in a folder "auth" only looks nice.
  if (!goesOut && !SIGNING_UP.test(question) && asked.some((w) => ABOUT_LOGIN.has(stem(w)))) {
    const most = Math.max(...Array.from(scores.values(), (m) => m.score));
    for (const m of scores.values()) if (logsIn(m.file) && !beside(m.file.path)) m.score = Math.max(m.score, most * FOR_LOGGING_IN + m.score * 0.1);
  }
  // All pages are called "page.tsx", or have "page" in their name, so the words don't say which one comes first. Their place in the site does:
  // they keep the same points, and share them out again.
  if (aboutPages) {
    const pages = [...scores.values()].filter((m) => m.job === "what people see" && !beside(m.file.path)).sort(bestFirst);
    const points = pages.map((m) => m.score), drawsItself = pages.some((m) => m.does === "It's a page." && isDrawn(m.file));
    const place = new Map(pages.map((m) => [m, placeInSite(m.file, m.does!, drawsItself)]));
    pages.sort((a, b) => place.get(b)! - place.get(a)!).forEach((m, i) => (m.score = points[i] - i / 1000)); // never as many points as the one before
  }

  // "How does useCart() work?" is about the file with useCart first, and then about others with a cart.
  const top = Math.max(1, ...Array.from(scores.values(), (m) => m.score));
  const withName = names.map((name) => {
    const all = files.filter((f) => hasName(f, name));
    // Of a page and its copy in the documentation, the page. But "cart.ts and cart.test.ts" asks for the test too.
    const own = aboutTests ? all : all.filter((f) => !beside(f.path));
    return (own.length ? own : all).map((file): Match => {
      const match = scores.get(file.path);
      const words = (match?.words ?? []).filter((w) => !name.toLowerCase().includes(w));
      return { file, score: top + (match?.score ?? 0), words: [name, ...words], exact: true, called: name };
    }).sort(bestFirst);
  });
  if (!names.length) {
    const said = saidWords(question, (word) => common.has(stem(word))), all = saidByName(known, said), own = all.filter((f) => !beside(f.path));
    // Hardly more than the best of the others, or an answer would leave those out: they show what's around it.
    const score = ({ path }: RepoFile) => top + (scores.get(path)?.score ?? 0) / 100;
    withName.push((aboutTests || !own.length ? all : own).map((file) => ({ file, score: score(file), words: said, exact: true, called: nameOfFile(file.path) })).sort(bestFirst));
  }
  // The names take turns, or "index.ts and cart.ts" would show only files called index.ts.
  const called = new Map<string, Match>();
  for (let turn = 0; turn < limit; turn++) for (const matches of withName) if (matches[turn] && !called.has(matches[turn].file.path)) called.set(matches[turn].file.path, matches[turn]);

  const sorted = [...called.values(), ...[...scores.values()].filter((m) => !called.has(m.file.path)).sort(bestFirst)];
  // The same file from another folder says nothing new. But "Where is error.tsx?" asks for every one of them.
  const once = (matches: Match[]) => (names.length ? matches : withoutCopies(map, inOneLanguage(map, matches), (m) => m.file));
  // Next to code, the title of a document only counts when no name fits the question.
  if (!sorted.length && !withTitles) return relevantFiles(map, question, limit, true);
  const main = once(sorted.filter((m) => m.called || !(aboutTests ? isBorrowed : beside)(m.file.path)));
  // A project without tests has none, also when a tool it uses brought some.
  if (!main.length) return once(tests ? sorted.filter((m) => !isForATool(m.file.path)) : sorted).slice(0, limit);
  // Flask itself has sessions but no login. The app in its tutorial has one, and that's what someone asking about it wants to see.
  const examples = main.some((m) => m.exact) ? [] : sorted.filter((m) => m.exact && isExample(m.file)).slice(0, MOST_EXAMPLES);
  const ordered = [main[0], ...examples, ...main.slice(1)];
  const shown = ordered.slice(0, SHOWN), other = otherSide(map, question, shown, main).slice(0, FOR_OTHER_SIDE);
  if (!other.length) return ordered.slice(0, limit);
  // What makes room for them is never the only file of its own side.
  const first = shown.slice(0, SHOWN - other.length), own = shown.find((m) => wordIndex(map).sideOf?.(m.file))!;
  if (!first.includes(own)) first.splice(-1, 1, own);
  return [...new Set([...first, ...other, ...ordered])].slice(0, limit);
}
