// One plain sentence for every file: what is it for? Made from the map alone, so it's there at once, for every
// project, without AI. Famous names come first, then the author's own words, then what the file's name, its
// contents and its roads say.
import { DOCUMENTS, FAMOUS, FROM_FRAMEWORKS, toolOf, TOOLS } from "./famous-files.ts";
import { isBorrowed, besideTheCode, FILLED_IN, filledInto, isDrawing, isEmail, isInTests, onlySoundsLikeATest, isStillWithoutTests, isSupporting, isTest, isTestsInOneFile, isUnread, measuresSpeed, mediaKind, pageOfApp, pageRole, withoutPackage } from "./files.ts";
import { filesByUse } from "./city/floors.ts";
import { pageByFile, pageByFolder } from "./file-routes.ts";
import { fixedJobOf, jobInDjango, jobOf } from "./jobs.ts";
import { isAnyTitle, mainSymbol, outerSymbols, withOwners } from "./opening.ts";
import { isFromFlutter, jobInFlutter } from "./platforms.ts";
import { isSecretFile } from "./secrets.ts";
import type { Saves } from "./sql.ts";
import type { CodeSymbol, RepoFile, RepoMap } from "./types.ts";
import { asOneWord, cutAtCapitals, isReadme, nameOfFile, startsAsOneWord } from "./words.ts";

export interface Purpose {
  text: string;
  /** Whose words they are: the author's, from the file itself, ours, worked out from the map, or the AI's. */
  by: "author" | "map" | "ai";
}

// The first word of a function that does something. "addToCart" says more as "add to cart" than as a name.
const DOING = new Set(("abort accept add allow animate append apply ask assert assign attach authenticate authorize begin bind block build calculate call cancel change check choose clean clear clip clone close collect combine compare compile compose compute configure confirm connect " +
  "convert copy count create decode decrypt delete deploy deserialize destroy detect determine disable disconnect dispatch display dispose divide download draw dump edit emit empty enable encode encrypt end enqueue ensure enter escape estimate evaluate execute expand expect explain export extend extract " +
  "fetch fill filter find finish fix flush fly focus follow forget format freeze gather generate get give go group guess handle hash hide highlight hydrate import include increment init initialize inject insert inspect install invalidate invoke join jump keep launch leave limit link list listen load lock log login logout look lookup " +
  "make manage map mark match measure merge migrate mock monitor mount move navigate normalize notify observe offer open order pack paginate paint parse patch pause pay pick place plan play poll pop post prepare present print process promote publish pull purge push put query read receive record redirect reduce refresh refund refuse register reject release reload " +
  "remember remove rename render reorder repair repeat replace reply report request require reserve reset resize resolve respond restart restore resume retrieve retry return revoke round route run sanitize save scan schedule score scroll search seed select send serialize serve set setup share shorten show shuffle shut sign simulate skip sleep sort split start stop store stream strip submit subscribe suggest summarize switch sync " +
  "take tell test throw toggle touch track transform translate trigger trim truncate try turn undo unlock unmount unregister unsubscribe unwrap update upload upsert use validate verify visit wait walk warn watch wrap write zoom").split(" "));

/** What things in a game do. In other code "swap" and "rotate" are often a detail of something bigger. */
const DOING_IN_A_GAME = new Set("aim bounce chase climb die dodge equip explode grab heal hurt kill respawn revive rotate shoot spawn spin steer swap teleport".split(" "));

/** In C# and some TypeScript, the "I" of "IEmailSender" says that it's an interface. The one of "iPhone" is part of the name. */
const INTERFACE = /^I(?=\p{Lu}\p{Ll})/u;

/** "parseGitHubURL" → "parse GitHub URL", "price-tag" → "price tag" */
export function wordsOf(name: string): string {
  return asOneWord(cutAtCapitals((startsAsOneWord(name) ? name : name.replace(INTERFACE, "")).replace(/LaTeX/g, "Latex").replace(/TeX/g, "Tex")) // each is one word
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => (/^(\p{Lu}[\p{Lu}\p{N}]+s?|\dD)$/u.test(w) ? w : w.toLowerCase()))
    .join(" "));
}

/** "a", "a and b", "a, b and 4 more". */
function listed(names: string[], most = 4): string {
  const all = [...new Set(names)].filter(Boolean);
  const shown = all.slice(0, all.length > most ? most - 1 : most);
  const last = all.length > shown.length ? `${all.length - shown.length} more` : shown.length > 1 ? shown.pop()! : "";
  return last ? `${shown.join(", ")} and ${last}` : shown.join("");
}

/** "a", "a and b", "a, b, and more". For what a file can do: "and 1 more" makes no sense there. Only the first `good` are shown. */
function listedLoosely(names: string[], good: number): string {
  const all = [...new Set(names)].filter(Boolean);
  const shown = Math.min(good, all.length > 4 ? 3 : 4);
  return shown >= all.length ? listed(all) : `${all.slice(0, shown).join(", ")}, and more`;
}

/** The name without its ending. The dot in "05.02-Linear-Regression.ipynb" is part of a chapter's number, which says nothing. Nor does the turn of a file in "0.auth.ts". */
const baseOf = (path: string) => nameOfFile(path).replace(/^\d+(\.\d+)+[-_ ]+(?=\p{L})|^\d{1,2}\.(?!(spec|test|min)\.)(?=\p{L}[^.]*\.)/u, "").replace(/(?<=.)\.[^]*$/, "");
/** The same for "shop/cart.ts" and "shop/cart.css". */
const withoutEnding = (path: string) => path.slice(0, path.length - nameOfFile(path).length) + baseOf(path);
/** What a test is about. In "req.baseUrl.js" the part after the dot says it. */
const testedBy = (path: string) => wordsOf(nameOfFile(path).replace(/(?<=[a-z])IT\.(java|kt)$/, "").replace(/(\.d)?\.\w+$/, "").replace(/^test_|[._-]?(tests?|specs?)(-d)?$/gi, ""));
const folderOf = (path: string) => path.split("/").slice(-2, -1)[0] ?? "";

/** "tests/cart/test.ts" is about the cart. */
const aroundTests = (path: string) => wordsOf(path.split("/").slice(0, -1).reverse().find((folder) => !/^(tests?|specs?|__tests__|src)$/i.test(folder)) ?? "");

/** "cart.js", and "shop/__init__.py" for a name that every folder has. */
const shortName = ({ path }: RepoFile) => (/^(__init__|index|mod)\./.test(nameOfFile(path)) ? path.split("/").slice(-2).join("/") : nameOfFile(path));

/** What's around a file. */
interface Around {
  /** The files it has roads to. */
  to: RepoFile[];
  /** The files with a road to it. */
  from: RepoFile[];
  /** Code next to it with the same name, such as cart.tsx for cart.css. */
  twin?: RepoFile;
  /** True in a folder "spec" that has tests in it. */
  amongSpecs: boolean;
  /** True when this project's tests have names that say so. Then another file in a folder with tests is no test itself. */
  testsHaveNames: boolean;
  /** True when this is the only file in the project that a program starts in. */
  onlyProgram: boolean;
  /** True for a page whose title is on other pages too, often because it began as a copy. */
  sharesTitle: boolean;
  /** In a game made with Unity or Godot, what its kinds of files are for. */
  game?: [RegExp, string][];
}

export function purposesOf(map: RepoMap): Map<string, Purpose> {
  const byPath = new Map(map.files.map((f) => [f.path, f]));
  const twins = new Map(map.files.filter((f) => f.parsedBy !== "none" && !isStyle(f) && !isTestFile(f.path)).map((f) => [withoutEnding(f.path), f]));
  const specs = new Set(map.files.filter((f) => isTestFile(f.path)).map((f) => specsFolder(f.path)));
  specs.delete("");
  const testsHaveNames = namedTests(map.files);
  const game = GAMES.find(({ sign }) => map.files.some((f) => sign.test(f.path)))?.kinds;
  const programs = map.files.filter((f) => isProgram(f) && !isSupporting(f.path));
  const titles = new Map<string, number>();
  for (const f of map.files) if (f.language === "html" && f.about) titles.set(f.about, (titles.get(f.about) ?? 0) + 1);
  const roads = new Map<string, Around>(map.files.map((f) => [f.path, { to: [], from: [], onlyProgram: programs.length === 1 && programs[0] === f, sharesTitle: (titles.get(f.about ?? "") ?? 0) > 1, twin: twins.get(withoutEnding(f.path)), amongSpecs: specs.has(specsFolder(f.path)), testsHaveNames: testsHaveNames(f.path), game }]));
  for (const e of map.edges) {
    const [from, to] = [byPath.get(e.from), byPath.get(e.to)];
    if (!from || !to) continue;
    roads.get(e.from)!.to.push(to);
    if (!e.asks) roads.get(e.to)!.from.push(from); // a server still starts by itself when pages ask it for something
  }
  return new Map(map.files.map((f) => [f.path, purposeOf(f, roads.get(f.path)!)]));
}

/** Every folder with its files, in the order that's best to read: the top folder, then the project's own code, then tests, examples and documents. */
export function foldersToRead(map: RepoMap): { path: string; files: RepoFile[] }[] {
  const inside = new Map<string, RepoFile[]>(map.districts.map((d) => [d.path, []]));
  for (const f of filesByUse(map.files).sort((a, b) => Number(isReadme(b)) - Number(isReadme(a)))) inside.get(f.district)?.push(f);
  const beside = besideTheCode(map);
  const place = (path: string) => (path === "(root)" ? 0 : path.startsWith(".") ? 3 : beside(`${path}/`) ? 2 : 1);
  return [...inside].map(([path, files]) => ({ path, files })).sort((a, b) => place(a.path) - place(b.path) || b.files.length - a.files.length);
}

/** The files of a district or folder that the AI may explain, most used first. */
export function filesToExplain(map: RepoMap, folder: string): RepoFile[] {
  const own = map.files.filter((f) => f.district === folder);
  const files = own.length ? own : map.files.filter((f) => f.path.startsWith(`${folder}/`));
  return filesByUse(files.filter((f) => !isUnread(f) && !isSecretFile(f.path)));
}

/** How many files the AI explains in one request. More would take too long and cost too much of the free limit. */
export const TOGETHER = 40;

/**
 * Which 40 of these files to ask the AI about next. Files can be explained already, from a folder around this one or inside it.
 * `asked` holds the parts that were asked before: a file the AI skipped then isn't asked again. null when nothing is left.
 */
export function nextToExplain(files: RepoFile[], isDone: (path: string) => boolean, asked: number[]): { part: number; fresh: number; left: number } | null {
  const parts: { part: number; fresh: number }[] = [];
  for (let part = 0; part * TOGETHER < files.length; part++) {
    const fresh = asked.includes(part) ? 0 : files.slice(part * TOGETHER, (part + 1) * TOGETHER).filter((f) => !isDone(f.path)).length;
    if (fresh) parts.push({ part, fresh });
  }
  return parts.length ? { ...parts[0], left: parts.reduce((sum, p) => sum + p.fresh, 0) } : null;
}

const isStyle = ({ language }: RepoFile) => ["css", "scss", "less"].includes(language);

function purposeOf(file: RepoFile, roads: Around): Purpose {
  if (!isFromFlutter(file) || isReadme(file)) return purposeByItself(file, roads);
  const text = jobInFlutter(file.path) ?? purposeByItself(file, roads).text;
  return { text: / in every /.test(text) ? text : `${text} Flutter puts this file in every project.`, by: "map" };
}

function purposeByItself(file: RepoFile, roads: Around): Purpose {
  if (file.library) return { text: `A library by other people, copied into this project: ${file.library}.`, by: "map" };
  const inGame = inAGame(file.path, roads.game);
  // "manifest.json" is about something else in a game than on a website.
  const famous = (inGame && !inGame.includes(": ") && inGame) || byName(file);
  if (famous) return { text: famous, by: "map" };
  const own = authorsWords(file);
  if (own) return { text: own, by: "author" };
  const placed = inGame ?? byPlace(file, roads);
  if (placed && file.opensGame) return { text: `${placed} The game starts here.`, by: "map" };
  if (placed) return { text: placed, by: "map" };
  const contents = byContents({ ...file, symbols: file.symbols && withOwners(file.symbols) }, roads);
  // "A window of the app: form3." says little. "It adds to the table books." does.
  const holds = file.saves && /^(An? |The (code|main)|Draws a part|What it does|Judging|Where the program)/.test(contents) ? `${contents}${inTheDatabase(file.saves)}` : contents;
  return { text: /program starts/.test(holds) ? holds : holds + canRun(file, roads), by: "map" };
}

/** What the author wrote about a file. The title of a page or a document isn't a sentence, so that one gets a sentence around it. */
export const authorsWords = (file: RepoFile) => ((["markdown", "html", "notebook"].includes(file.language) && pageRole(file.path) !== "part") || file.library || isFromFlutter(file) || byName(file) ? undefined : file.about);

/** True for a file with a name that means the same in every project, such as a licence or the settings of a tool. */
export const hasFixedJob = (file: RepoFile) => !!byName(file);

function byName({ path, language, starter, setsUp }: RepoFile): string | undefined {
  const name = nameOfFile(path).toLowerCase();
  if (isSecretFile(path)) return "Settings that can hold passwords or keys. RepoPolis never sends it to the AI.";
  const [, , folder, setting] = /(^|\/)(application\/config|app\/Config)\/(\w+)\.php$/.exec(path) ?? [];
  const known = setting?.toLowerCase().replaceAll("_", "");
  if (known && Object.hasOwn(IN_CODEIGNITER, known)) return IN_CODEIGNITER[known];
  if (folder === "app/Config") return `Settings: ${wordsOf(setting)}.`;
  const wrong = /(^|\/)errors\/(.+\/)?error_(\w+)\.php$/.exec(path)?.[3];
  if (wrong) return `What ${/\/cli\//.test(path) ? "the command line shows" : "visitors see"} when something goes wrong: ${wordsOf(wrong)}.`;
  const isDocument = ["markdown", "text", "html", "other"].includes(language);
  if (starter && isReadme({ path })) return `The readme that ${starter} puts in every new project. It says little or nothing about this one.`;
  // Angular and Ruby on Rails also write one for each new part that someone adds.
  if (starter && isTest(path)) return `The test that ${starter} ${/^(Angular|Ruby)/.test(starter) && !/(^|\/)app\.[^/]+$/.test(path) ? "writes for every new part of an app" : "puts in every new project"}. It says little or nothing about this one.`;
  if (isDocument && /^readme/.test(name)) return path.includes("/") ? "Introduces this folder: what's in it and how to use it." : `Introduces the project: what it is${setsUp ? " and how to run it" : ""}. Start here.`;
  if (WORKFLOW.test(path)) return undefined; // "playwright.yml" there runs the tests, it doesn't hold their settings
  const tool = toolOf(name);
  if (tool) return `Settings for ${TOOLS[tool]}.`;
  return [...(isDocument ? DOCUMENTS : []), ...FAMOUS].find(([pattern]) => pattern.test(name))?.[1];
}

const WORKFLOW = /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/;

// Go only runs files that end in "_test.go". Its "test_helpers.go" is no test.
const isTestFile = (path: string) =>
  !PREPARES_TESTS.test(path) && !HELPS_TESTS.test(path) && !onlySoundsLikeATest(path) && (/[._-](test|spec)s?(-d)?\.\w+$|(^|\/)test_[^/]+(?<!\.go)$|((Tests?|Specs?)\.\w+|[a-z]IT\.(java|kt))$/.test(path) || (/(^|\/)tests?\.\w+$/.test(path) && isInTests(path)) || isTestsInOneFile(path));
// In Python, "test_utils.py" is a test of the utils.
const HELPS_TESTS = /(^|\/)(test-(helpers?|utils?)\.\w+|test_?(helpers?|utils?)\.(go|rs|[jt]sx?))$/i;
/** "setupTests.js" is in every project that Create React App made, and "test_helper.rb" in every one of Rails. */
const PREPARES_TESTS = /(^|\/)(setup[-_]?(tests?|jest|vitest)|(jest|vitest|tests?|e2e|cypress)[-_.]?setup|global[-_.]?setup)\.[cm]?[jt]sx?$|(^|\/)(test|spec|rails)_helper\.(rb|exs)$/i;
/** The same in a folder with tests, where a shorter name is enough: "setup.ts", "auth.setup.ts" and "bootstrap.php". */
const PREPARES_NEARBY = /(^|\/)(([\w-]+\.)?setup\.[cm]?[jt]sx?|bootstrap\.php)$/i;
/** What tests are tried on. "Samples" with a capital is where Json.NET keeps the tests of its documentation. */
const TEST_SAMPLES = /(^|\/)(testdata|fixtures?[-_\d]*|__fixtures__|snapshots?|__snapshots__|expectdata|examples?)\/|(^|\/)fixtures?\.\w+$/i;
const TEST_CASES = /(^|\/)(samples|pass|fail)\//;
/** These can hold the tests themselves too, unless those have names of their own. */
const MAYBE_SAMPLES = /(^|\/)(data|(test[-_]?)?cases|inputs?|outputs?|expected)\//;
function isSample(path: string, testsHaveNames: boolean): boolean {
  const kind = withoutPackage(path);
  return TEST_SAMPLES.test(kind) || TEST_CASES.test(kind) || (testsHaveNames && MAYBE_SAMPLES.test(kind));
}
const FOR_TESTS = /(^|\/)(e2e|testdata|fixtures?|__fixtures__|__mocks__|__snapshots__)\//i;
/** A folder "spec" holds tests in some projects, and in others documents that say how something should work. */
const IN_SPECS = /(^|\/)specs?\//i;
const specsFolder = (path: string) => {
  const found = IN_SPECS.exec(path);
  return found ? path.slice(0, found.index + found[0].length) : "";
};

/**
 * Says for each file whether the tests in its language have names, such as "cart.test.ts". Express calls none of its tests
 * that. In "__tests__" Jest takes every file for a test, so there it has to be the habit of the project.
 */
function namedTests(files: RepoFile[]): (path: string) => boolean {
  const kindOf = (path: string) => path.replace(/^.*\./s, "").replace(/^([cm]?[jt]sx?|svelte|vue)$/, "js").replace(/^kts?$/, "java");
  const counts = new Map<string, { all: number; named: number }>();
  for (const { path, parsedBy } of files) {
    const isNamed = isTestFile(path);
    if (parsedBy === "none" || !(isNamed || isInTests(path)) || isSample(path, true)) continue;
    const kind = kindOf(path), count = counts.get(kind) ?? { all: 0, named: 0 };
    counts.set(kind, { all: count.all + 1, named: count.named + Number(isNamed) });
  }
  return (path) => {
    const { all, named } = counts.get(kindOf(path)) ?? { all: 1, named: 0 };
    return named >= 3 && named / all >= (path.includes("__tests__/") ? 0.5 : 0.1);
  };
}

/** In a folder with tests, what only helps them by its name or by its place. */
const HELPS_NEARBY = /(^|\/)(support|setup|mocks?|common|shared|config)|helper|util/i;
const helpsByName = (path: string) => nameOfFile(path).startsWith("__init__.") || /(^|[/.])Test[A-Z]\w*\//.test(path) || HELPS_NEARBY.test(path.replace(/^.*?(tests?|specs?|e2e)\//i, ""));
/** reveal.js has a page for each of its tests: "test/test-markdown.html". */
const RUNS_TESTS = /(^|[/_-])(qunit|mocha|jasmine|chai)([/.-]|$)/i;
const isTestPage = ({ path, language, imports, external }: RepoFile) => language === "html" && isInTests(path) && [...imports, ...external].some((name) => RUNS_TESTS.test(name));

/** Tests in languages that we don't read, by their names: "cart_test.exs", "init_spec.lua", "profiles.test.sql", "Login.feature". */
const TEST_NOT_READ = /(^|\/)test[-_][^/]+\.(lua|r|jl|coffee)$|[._-](test|spec)s?\.(exs|lua|r|jl|coffee|sql|sh|bats|ps1)$|[a-z]Tests?\.mm?$|\.(feature|bats)$/i;
const SCRIPT = /\.(sh|bash|zsh|fish|bat|cmd|ps1)$/i, CODE_NOT_READ = /\.(exs?|erl|lua|r|jl|coffee|mm?|hs|clj|pl|nim|zig)$/i;
const isTestNotRead = ({ path, parsedBy }: RepoFile) => parsedBy === "none" && TEST_NOT_READ.test(path) && (SCRIPT.test(path) ? isInTests(path) : isTest(path)); // "rename_test.sh" renames tests

/** The files that hold tests: not what helps those, what they're tried on, or what measures speed. */
export function filesWithTests(map: RepoMap): RepoFile[] {
  const haveNames = namedTests(map.files), used = new Set(map.edges.filter((e) => e.type === "import").map((e) => e.to));
  return map.files.filter((f) => {
    const { path } = f;
    if ((f.parsedBy === "none" && !isTestNotRead(f)) || !isTest(path) || isBorrowed(path) || f.made || f.library || isSketch(f) || isStillWithoutTests(f) || measuresSpeed(path) || isSample(path, haveNames(path))) return false;
    if (isTestPage(f) || isTestFile(path) || isTestNotRead(f)) return true;
    return !isStyle(f) && f.language !== "html" && !used.has(path) && !PREPARES_TESTS.test(path) && !PREPARES_NEARBY.test(path) && !HELPS_TESTS.test(path) && !helpsByName(path);
  });
}

/** In Rails and Laravel every kind of thing has a folder with these pages, so the folder says what they're about. */
const EVERY_FOLDER_HAS = /^(index|show|edit|create|new|delete|details?|list|default|_?form)$/i;
/** The first page of a site made with ASP.NET. Folders with a dot in their names are projects, such as "Shop.Web". */
const OPENS_THE_SITE = /(^|\/)(((pages|views\/home)\/index\.(cshtml|vbhtml|razor))|([^/]+\.[^/]+\/)default\.aspx)(\.(cs|vb))?$|^default\.aspx(\.(cs|vb))?$/i;
/** "Cart/Index.cshtml" is about the cart, and "users/edit.html.erb" about editing users. */
const withFolder = (path: string, base: string) => wordsOf(EVERY_FOLDER_HAS.test(base = base.replace(/(\w)Partial$/, "$1")) || /^(add|update)$/i.test(base) ? `${folderOf(path)} ${base.replace(/^(index|default)$/i, "")}` : base);
/** Kinds of files that say what they're for, whatever is in them. The words of the file's name come after it. */
const KINDS: [RegExp, string][] = [
  [/(^|\/)nbproject\//, "Settings for NetBeans, the program this project was made with."],
  [/(^|\/)\.settings\/|(^|\/)\.(classpath|project)$/, "Settings for Eclipse, the program this project was made with."],
  [/(^|\/)\.idea\/|\.iml$/, "Settings for the code editor this project was made with."],
  [/(^|\/)(build|target)\/classes\/|(^|\/)out\/production\//, "Made by a tool when the project was built"],
  [/\.(storyboard|xib)$/, "How a part of the app's screen is laid out"],
  [/(^|\/)res\/layout[\w-]*\/[^/]+\.xml$/, "How a part of the app's screen is laid out"],
  [/(^|\/)res\/(drawable|mipmap)[\w-]*\/[^/]+\.xml$/, "A drawing for the app"],
  [/(^|\/)res\/(values|color)[\w-]*\/[^/]+\.xml$/, "Fixed values for the app"],
  [/\.proto$/, "Describes the messages that programs send each other"],
  [/\.(graphqls?|gql)$/, "Describes what programs can ask the server"],
  [/\.prisma$/, "Describes the tables of the database"],
  [/\.tf$/, "Describes the servers that the project runs on"],
  [/\.feature$/, "Says in plain sentences what must work"],
  [/\.rake$/, "Commands to run by hand"],
  [/\.(ps1|bat|cmd)$/, "A script to run by hand"],
  [/\.resx$/i, "Pictures and texts that the program uses"],
  [/\.myapp$/, "Settings of the program for Visual Studio, such as which window opens first."],
  [/\.slnx?$/, "Lists the parts of the project, for Visual Studio."],
  [/\.(vcxproj(\.filters)?|dsp|dsw)$/, "Lists the files of the project, for Visual Studio."],
  [/\.(gd)?shader$|\.(glsl|hlsl|cginc|wgsl|frag|vert|shadergraph)$/, "Tells the graphics card how to draw something"],
  [/\.(fbx|obj|gltf|glb|dae|blend|stl)$/i, "A 3D model"],
  [/(^|\/)\.husky\/[^/.]+$/, "Runs by itself at this moment in git"],
  [/(^|\/)(bin|scripts?)\/[^/.]+$/, "A command to run by hand"],
  [/\.(csv|tsv)$/, "A table with facts"],
  [/\.(properties|props|targets|conf|ini|cfg)$/, "Settings"],
];
/** The texts of an app: Apple's ("nl.lproj/Shop.strings"), .NET's ("Shop.nl.resx"), Android's ("res/values-nl/strings.xml") and Java's ("messages_nl.properties"). */
const TEXTS = /\.(strings|stringsdict|xcstrings)$|\.[a-z]{2}(-[A-Za-z]{2,4})?\.resx$|(^|\/)res\/values(-[\w-]+)?\/strings\.xml$|(^|\/)messages(_\w+)?\.properties$/;

/** Programs for making games, by the files that only they make, with the kinds of files a game has in them. */
const GAMES: { sign: RegExp; kinds: [RegExp, string][] }[] = [
  {
    sign: /\.(unity|prefab|asmdef)$|(^|\/)ProjectSettings\/ProjectVersion\.txt$/,
    kinds: [
      [/(^|\/)Packages\/manifest\.json$/, "Lists the outside packages that the game needs."],
      [/(^|\/)Packages\/packages-lock\.json$/, "The exact version of every outside package. A tool writes it."],
      [/(^|\/)ProjectSettings\/ProjectVersion\.txt$/, "Says which version of Unity the game is made with."],
      [/(^|\/)ProjectSettings\/[^/]+$/, "Settings of the game in Unity"],
      [/\.unity$/, "A scene of the game, such as a level or a menu"],
      [/\.prefab$/, "An object that the game can use many times (a prefab)"],
      [/\.anim$/, "Makes something in the game move (an animation)"],
      [/\.(override)?controller$/i, "Says which animation plays when"],
      [/\.mat$/, "What a surface in the game looks like (a material)"],
      [/\.physicsMaterial2D$|\.physicMaterial$/, "How slippery and bouncy something in the game is"],
      [/\.inputactions$/, "Which keys and buttons the game listens to"],
      [/\.asmdef$/, "Groups code that Unity builds together"],
      [/\.asset$/, "Data for the game, made in Unity"],
    ],
  },
  {
    sign: /\.tscn$|(^|\/)project\.godot$/,
    kinds: [
      [/(^|\/)project\.godot$/, "The settings of the game. Open this file in Godot to see the game."],
      [/\.t?scn$/, "A scene of the game, such as a level, a menu or one object"],
      [/\.t?res$/, "Data for the game, made in Godot"],
    ],
  },
];
/** What a file is for in a game, or undefined when it says nothing special. */
const inAGame = (path: string, kinds: [RegExp, string][] = []) => withName(kinds.find(([pattern]) => pattern.test(path))?.[1], path);
/** Puts the words of the file's name behind it, unless it's a whole sentence already. */
const withName = (what: string | undefined, path: string) => (!what || what.endsWith(".") ? what : `${what}: ${wordsOf(baseOf(path))}.`);

/** What the folder and the kind of file say. */
function aDocument({ path, about }: RepoFile): string {
  const name = wordsOf(baseOf(path)), saysMore = !/^(index|readme)?$/i.test(name) && name.toLowerCase() !== about?.toLowerCase();
  return about && !(isAnyTitle(about) && saysMore) ? `A document: "${about.replace(/(?<=[^.])\.$/, "")}".` : `A document, judging by its name about: ${name}.`;
}

function byPlace(file: RepoFile, { to, from, twin, amongSpecs, testsHaveNames, sharesTitle }: Around): string | undefined {
  const { path, language } = file;
  const base = baseOf(path);
  const kind = mediaKind(path);
  if (kind) {
    const what = kind === "font" ? `Letters (a font)${from.length ? " for the pages" : ""}` : kind === "image" ? (/icon|logo/i.test(base) && !from.length ? `A picture: ${wordsOf(base)}` : "A picture") : kind === "audio" ? "A sound" : "A video";
    const uses = kind === "font" ? "used by" : "shown by";
    return from.length ? `${what}, ${uses} ${listed(from.map((f) => nameOfFile(f.path)), 2)}.` : `${what}.`;
  }
  if (isUnread(file)) return `${language === "document" ? "A document to download" : "A file that a page links to"}${from.length ? `, from ${listed(from.map((f) => nameOfFile(f.path)), 2)}` : ""}.`;
  if (WORKFLOW.test(path)) return `Runs by itself on GitHub: ${wordsOf(base)}.`;
  if (/(^|\/)\.github\/issue_template\//i.test(path)) return `The form for people who report something on GitHub: ${wordsOf(base)}.`;

  const isData = ["json", "yaml", "toml", "text", "other"].includes(language);
  const isPage = isStyle(file) || ["html", "pug", "markdown"].includes(language);
  if (isInTests(path) && measuresSpeed(path) && !isData) return "Helps to measure how fast the code is.";
  if (isSketch(file)) return undefined; // "SPIFFS_Test" tries out a part of the board, and has no tests in it
  if (isTestFile(path) && file.parsedBy !== "none" && !isPage) {
    if (isStillWithoutTests(file)) return "A place for tests. There are none in it yet.";
    const tested = whatItTests(base, to);
    const about = testedBy(path) || aroundTests(path);
    return tested ? `Checks that ${shortName(tested)} works.` : about ? `Checks that this works: ${about}.` : "Checks that the project works.";
  }
  const helping = inside(file);
  const helpsTests = `Helps the tests${helping ? `: ${helping}` : ""}.`;
  if (HELPS_TESTS.test(path)) return helpsTests;
  if (PREPARES_TESTS.test(path)) return "Gets everything ready before the tests run.";
  if (isInTests(path) || FOR_TESTS.test(path) || amongSpecs) {
    if (isTestPage(file)) return `A page that runs tests in the browser${/^tests?\.\w+$/i.test(nameOfFile(path)) ? "" : `: ${wordsOf(base.replace(/^tests?[-_.]|[-_]?tests?$/i, ""))}`}.`;
    if (language === "markdown" && /^[A-Z][A-Z_-]+$/.test(base)) return aDocument(file); // "test/TESTING.md"
    if (file.parsedBy === "none" && !isSample(path, testsHaveNames)) {
      const name = wordsOf(base);
      if (/\.feature$/i.test(path)) return `Says step by step what should work, and the tests try it: ${name}.`;
      if (isTestNotRead(file)) return `Checks that this works: ${testedBy(path) || name}.`;
      if (SCRIPT.test(path)) return `A script that helps with the tests: ${name}.`;
      if (CODE_NOT_READ.test(path) || (language === "other" && !nameOfFile(path).includes("."))) return `Part of the tests: ${name}.`;
    }
    if (isData || isPage || file.parsedBy === "none" || isSample(path, testsHaveNames)) return "Sample data for the tests.";
    if (PREPARES_NEARBY.test(path)) return "Gets everything ready before the tests run.";
    if (/(^|\/)(global[-_.]?)?teardown\.\w+$/i.test(path)) return "Cleans up after the tests.";
    if (path.includes("__mocks__/")) return `Stands in for the real ${base === "index" ? folderOf(path) : base} while the tests run.`;
    if (testsHaveNames && /(^|\/)factor(y|ies)\//i.test(path)) {
      const about = base === "index" ? "" : wordsOf(base).replace(/ factory$/, "");
      return `Makes sample data for the tests${about ? `: ${about}` : ""}.`;
    }
    if (from.length > 0 || helpsByName(path)) return helpsTests;
    return `${testsHaveNames ? "Part of the tests" : "Checks that this works"}: ${testedBy(path) || wordsOf(base)}.`;
  }

  if (/(^|\/)(migrations?|migrate)\//i.test(path) && !/^(__init__|env)$/.test(base)) {
    // "20240105_add_users", and Alembic's "834b1a697901_user_tokens".
    const step = wordsOf((/^(migration|up|down|index)$/.test(base) ? folderOf(path) : base).replace(/^((?=[a-f]*\d)[\da-f]{8,16}_|[\dT_-]+)/, "")).replace(/^auto \d.*$/, "");
    return `One step in building the database${step ? `: ${step}` : ""}.`;
  }
  if (/(^|\/)meta\/\d+_snapshot\.json$/.test(path)) return "What the database looked like after one step in building it. A tool writes it.";
  if (/(^|\/)meta\/_journal\.json$/.test(path)) return "Lists the steps in building the database. A tool writes it.";
  if (/(^|\/)docs?\/(.+\/)?conf\.py$/.test(path)) return "Settings for Sphinx, which builds the documentation.";
  // Code in "languages" is about programming languages more often: go.js, c.js.
  const texts = (isData ? /(^|\/)(locales?|i18n|translations?|langs?|languages)\//i : /(^|\/)(locales?|i18n|translations?|langs?)\//i).exec(path);
  if (texts && (isData || isLanguage(base))) return textsIn(path.slice(texts.index + texts[0].length));
  // Laravel has "lang/nl/auth.php", and CodeIgniter "language/dutch/auth_lang.php".
  const inPhp = language === "php" && !file.symbols?.length ? /(?:^|\/)lang\/([a-z]{2}(?:[-_]\w{2,4})?\/.+)$|(?:^|\/)language\/([a-z-]+)\/(\w+)_lang\.php$/i.exec(path) : null;
  if (inPhp) return inPhp[1] ? textsIn(inPhp[1]) : textsIn(`${inPhp[3]}.php`, inPhp[2]);
  if (TEXTS.test(path)) return textsIn(nameOfFile(path).replace(/^messages_/, "messages."), /(?:^|\/)(?!Base\.)([\w-]+)\.lproj\//.exec(path)?.[1] ?? /\/values-([\w-]+)\//.exec(path)?.[1]);
  if (language === "markdown") return aDocument(file);
  if (language === "notebook") return file.about ? `A notebook, with text and code: "${file.about}".` : `A notebook, with text and code, judging by its name about: ${wordsOf(base)}.`;
  // CodeIgniter puts this one in every folder.
  if (base === "index" && file.about === "403 Forbidden") return "Keeps visitors from looking into this folder.";
  const role = (!file.symbols?.length || language === "html") && (!filledInto(path) || isEmail(path)) ? pageRole(path) : undefined;
  if (role === "layout") return layoutAround(base);
  if (role) return `A part of a page: ${withFolder(path, base)}.`;
  if (isEmail(path)) return /[-_]subject\.\w+$/.test(path) ? `The subject line of an email: ${wordsOf(base.replace(/[-_]subject$/, ""))}.` : `An email that gets sent: ${wordsOf(base.replace(/(?<=.)(?<!^(change|reset|confirm|verify|update|new|add)[-_]?)([-_]?[eE]mail|[-_]message)$/i, ""))}.`;
  const intoFile = filledInto(path);
  if (intoFile && !file.symbols?.length) return `A template for ${intoFile}. A program fills it in.`;
  const wrong = whenItGoesWrong(file, base);
  if (wrong) return wrong;
  // In Angular every part of the screen has its HTML in a file of its own.
  const drawnBy = language === "html" && from.find((f) => withoutEnding(f.path) === withoutEnding(path) && f.external.includes("@angular/core"));
  if (drawnBy) return `What ${shortName(drawnBy)} shows on the screen.`;
  if (OPENS_THE_SITE.test(path) && !/(^|\/)(areas|admin)\//i.test(path) && !file.about) return `The ${language === "html" ? "" : "code behind the "}first page visitors see.`;
  if (language === "html" && sharesTitle && !EVERY_FOLDER_HAS.test(base)) return `A page: ${wordsOf(base)}. Its title, "${file.about}", is on other pages too.`;
  if (language === "html" && (file.about || !FILLED_IN.test(path))) return file.about ? `The page "${file.about}".` : base === "index" ? "The first page visitors see." : `A page: ${wordsOf(base)}.`;
  if (/(^|\/)(routes\/(web|api|auth)\.php|config\/routes\.rb|urls\.py)$/.test(path)) return "Says which address leads to which code.";
  if (FILLED_IN.test(path) && (language === "html" || !file.symbols?.length)) return `A template for a page: ${withFolder(path, base)}.`;
  if (file.web && !file.made) return forVisitors(file, file.web, to);
  if (isStyle(file)) {
    return twin ? `How ${shortName(twin)} looks: its colours, sizes and layout.` : `How things look: colours, sizes and layout${/^(index|main|styles?|globals?|app)$/i.test(base) ? "" : `, for ${wordsOf(base)}`}.`;
  }
  if (language === "text") return `A text, judging by its name about: ${wordsOf(base)}.`;
  const isDrawn = /\.designer\.(cs|vb)$/i.test(path) && !!file.symbols?.some((s) => s.name === "InitializeComponent");
  if (file.made && (isDrawn || isDrawing(path))) return withName("How a window of the app looks, as the tool that drew it keeps it", path.replace(/\.designer(?=\.\w+$)/i, ""));
  // ASP.NET keeps the code of a page in a file of its own, next to it.
  const behind = /([^/]+)\.(cshtml|vbhtml|razor|aspx|ascx|master)\.(cs|vb)$/i.exec(path)?.[1];
  if (behind) return `The code behind ${/\.(ascx|master)\./i.test(path) ? "a part of the pages" : "a page"}: ${withFolder(path, behind)}.`;
  if (isServlet(file)) return withName("Answers when a page asks for it or sends it a form", path.replace(/(Servlet|Srv|Controller)(?=\.\w+$)/, ""));
  const framework = file.symbols?.length ? undefined : FROM_FRAMEWORKS.find(([pattern]) => pattern.test(path))?.[1];
  if (framework) return framework;
  const fixed = fixedJobOf(file);
  if (fixed) return `${fixed.says}${fixed.about ? `: ${wordsOf(fixed.about)}` : ""}.`;
  return withName(KINDS.find(([pattern]) => pattern.test(path))?.[1], path) ?? pageOfTheSite(path) ?? atItsAddress(file);
}

const inTheDatabase = ({ how, tables }: Saves) => ` It ${how} the table${tables.length > 1 ? "s" : ""} ${listed(tables, 3)}.`;

/** A class that a website made with Java runs for an address. "doGet" is what it does when someone opens that, and "doPost" when they send something. */
/** A file of a site in plain PHP, by what it does when a visitor asks for it. */
function forVisitors({ path }: RepoFile, { is, form, login, saves }: NonNullable<RepoFile["web"]>, to: RepoFile[]): string {
  const base = baseOf(path), folder = folderOf(path), topic = withFolder(path, base);
  const database = saves ? inTheDatabase(saves) : "";
  switch (is) {
    case "page": {
      const withForm = login ? " with a form to log in" : form ? " with a form" : "";
      if (base !== "index") return `A page${withForm}: ${topic}.${database}`;
      return `${/^(public|htdocs|www|web|html)?$/i.test(folder) ? "The first page visitors see" : `The first page of the folder ${folder}`}${login ? `,${withForm}` : ""}.${database}`;
    }
    case "part":
      return `A part of a page: ${topic}.`;
    case "answer":
      return `Answers when a page ${form ? "sends it a form" : "asks for it"}: ${topic}.${database}`;
    case "connection":
      return "Connects the site to its database.";
    case "guard":
      return "Keeps out visitors who aren't logged in.";
    case "exit":
      return "Logs the visitor out.";
    case "bundle":
      return `Brings together what other files need: ${listed(to.filter((f) => !isUnread(f)).map(shortName), 3)}.`;
  }
}

const isServlet = ({ path, language, symbols }: RepoFile) =>
  ["java", "kotlin"].includes(language) && !!symbols?.some((s) => s.kind === "method" && (/^do(Get|Post)$/.test(s.name) || (s.name === "service" && /Servlet\.\w+$/.test(path))));

const isLanguage = (word: string) => /^[a-z]{2}([-_]\w{2,4})?$/i.test(word);

/** The language is the name of the file ("nl.json"), a part of it ("shop.en.json") or a folder ("fr/shop.json"). */
function textsIn(path: string, known?: string): string {
  const name = nameOfFile(path).split(".").slice(0, -1);
  const language = known ?? [...path.split("/").slice(0, -1), ...name].find(isLanguage);
  const about = wordsOf(name.filter((part) => part !== language).join(" ").replace(/^(localizable|messages|strings|resources)\b/i, ""));
  return `The app's texts${language ? ` in one language: ${language}` : ""}${about ? `, for ${about}` : ""}.`;
}

const NOT_FOUND = "What visitors see when a page doesn't exist.";
const NOT_ALLOWED = "What visitors see when they may not open a page.";
const WENT_WRONG = "What visitors see when something goes wrong.";
const pageAt = (address: string) => (address === "/" ? "The home page." : `The page at ${address}.`);

const frameAt = (address: string) => `The frame around every page${address === "/" ? "" : ` in ${address}`}.`;

/** The same for Remix, React Router, TanStack and Expo, where the name of a file is its address. */
function atItsAddress(file: RepoFile): string | undefined {
  const { is, address = "" } = pageByFile(file) ?? {};
  return is === "page" ? (address === "/*" ? NOT_FOUND : pageAt(address)) : is === "frame" ? frameAt(address) : is && `Answers requests to ${address}.`;
}

function pageOfTheSite(path: string): string | undefined {
  const { name, address = "", inSvelte, isCode } = pageByFolder(path) ?? {};
  if (!name) return undefined;
  const home = address === "/";
  if (inSvelte && isCode && name !== "server") return `Gets what ${name === "layout" ? `every page${home ? "" : ` in ${address}`}` : home ? "the home page" : `the page at ${address}`} needs.`;
  switch (name) {
    case "page": return pageAt(address);
    case "server":
    case "route": return `Answers requests to ${address}.`;
    case "layout":
    case "template": return frameAt(address);
    case "loading": return `What visitors see while ${home ? "a page" : address} loads.`;
    case "not-found": return NOT_FOUND;
    case "default": return undefined;
    default: return WENT_WRONG;
  }
}

/** Every page has it, or it's the only one: "Layout.astro", "layouts/default.vue". */
const FOR_ALL_PAGES = /^_?(base|baseof|boilerplate|layout|default|main|mainlayout|theme|app|application|index)$/i;
/** "404.html" and "NotFound.jsx". A part of the screen called "Error" can also be one red line under a form, so there the name has to say more. */
function whenItGoesWrong(file: RepoFile, base: string): string | undefined {
  const isPage = file.language === "html" || (FILLED_IN.test(file.path) && !file.symbols?.length);
  if (!isPage && (!isComponent(file) || /(^|\/)(cards?|ui|icons?)\//.test(file.path))) return undefined;
  const name = base.replace(/^_/, "").replace(/[-_]?(page|screen|view)$/i, "");
  if (/^(404|4xx|(page)?[-_]?not[-_]?found)$/i.test(name)) return NOT_FOUND;
  if (isPage ? /^(401|403|forbidden|unauthori[sz]ed|(access|permission)[-_]?denied)$/i.test(name) : /^(forbidden|unauthori[sz]ed|(access|permission)[-_]?denied)$/i.test(name)) return NOT_ALLOWED;
  return (isPage ? /^(5\d\d|5xx|50x|(server|internal)?[-_]?error|exception)$/i : /^(500|(server|internal)[-_]?error)$/i).test(name) || (/^error$/i.test(name) && name !== base.replace(/^_/, "")) ? WENT_WRONG : undefined;
}
const layoutAround = (name: string) => (FOR_ALL_PAGES.test(name) ? "The layout around the pages: what they all have in common." : `The layout for one kind of page: ${wordsOf(name)}.`);
/** The settings that every site made with CodeIgniter has. */
const MAIN_SETTINGS = "The main settings of the site, such as its address.";
const IN_CODEIGNITER: Record<string, string> = {
  app: MAIN_SETTINGS, config: MAIN_SETTINGS,
  autoload: "Lists what the site loads for every page.",
  constants: "Names for the fixed values that the whole site uses.",
  database: "Says how the site reaches its database.",
  doctypes: "The first line that each version of HTML wants on a page.",
  email: "Settings for sending emails.",
  filters: "Says what's checked before and after a visit, such as who's logged in.",
  foreignchars: "Says which plain letter stands for a letter with an accent.",
  foreigncharacters: "Says which plain letter stands for a letter with an accent.",
  hooks: "Code that runs at fixed moments, such as before every page.",
  migration: "Settings for changing the database step by step.",
  migrations: "Settings for changing the database step by step.",
  mimes: "Lists kinds of files and how their names end.",
  paths: "Says where the site's folders are.",
  routes: "Says which address leads to which code.",
  useragents: "Lists browsers, phones and robots, to tell which one a visitor has.",
  validation: "Rules for checking what people fill in.",
};
/** What Vue calls by itself, or what only passes a value on. */
const BY_ITSELF = /^(data|setup|created|mounted|updated?|destroyed|get|set|render|load|getStaticPaths)$/;
/** Folders that hold all kinds of parts. "card" in "media" is a media card, but in "ui" it's just a card. */
const ANY_PART = /s$|^(ui|src|app|lib|common|shared|base|core|global|layout|custom|general|misc)$/i;

/** Vue, Svelte and Astro keep one part of the screen in every file. The file's name is its name, and in a folder for pages it's a page. */
function partInAFile(file: RepoFile): string {
  const { path, language } = file;
  const base = baseOf(path), folder = folderOf(path);
  const symbols = outerSymbols(nameOfFile(path), file.symbols ?? []);
  const topic = wordsOf(/^index$/i.test(base) && folder ? folder : /^\w+$/.test(wordsOf(base)) && folder && !ANY_PART.test(folder) && /(^|\/)components\//.test(path) && !wordsOf(folder).includes(wordsOf(base)) ? `${folder} ${base}` : base) || nameOfFile(path);
  // section "Our mission" and section#projects. A heading of 40 letters was cut off, and a nav only has a label for screen readers.
  const titles = symbols.filter((s) => s.kind === "part").map(({ name }) => /^(?!nav )\w+ (".{1,39}")$/.exec(name)?.[1] ?? wordsOf(/^section#([a-z\d-]+)$/.exec(name)?.[1] ?? ""));
  const shown = new Set(titles.filter((title) => title && !topic.includes(title.replaceAll('"', "").toLowerCase())));
  const shows = shown.size > 1 ? ` It shows: ${listed([...shown])}.` : "";

  // Astro and Nuxt make the address from the file's name: "pages/blog/[slug].vue". A Vue app without Nuxt has "pages/LoginPage.vue".
  const page = /(?:^|\/)pages\/(.+)\.(?:astro|vue)$/.exec(path)?.[1];
  if (page && !/(^|\/)(_|components\/)/.test(page) && (language === "astro" || !/\p{Lu}/u.test(page))) {
    const address = `/${page.replace(/(^|\/)index$/, "")}`;
    return address === "/404" ? NOT_FOUND : address === "/500" ? WENT_WRONG : `${pageAt(address)}${shows}`;
  }
  const name = base.replace(/(?<=.)[-_]?layout$/i, "");
  if (name !== base || /^layout$/i.test(base) || /(^|\/)_?layouts\/[^/]+$/i.test(path)) return layoutAround(name);
  if (/^app$/i.test(base)) return "The whole screen, with all its other parts inside.";
  if (/^(.*\/)?error\.vue$/.test(path) && folder !== "components") return WENT_WRONG;
  const screen = base.replace(/(?<=[a-z\d])(Page|View|Screen)$|(?<=.)[-_](page|view|screen)$/, ""); // not "Overview"
  const among = /(^|\/)(pages|views)\/(?!(.+\/)?(_[^/]*|components|partials|parts|widgets|modals)\/)|(^|\/)screens\/[^/]+$/i.test(path) && !/(form|button|card|modal|dialog|item|row|block|section|icon|header|footer|nav|bar|menu|input|base)$/i.test(base);
  if (screen !== base || among) {
    const about = /^(create|edit|new|show|list|details?|add|update)$/i.test(screen) && !/^(pages|views)$/i.test(folder) ? `${folder} ${screen}` : screen; // "Pages/Profile/Edit.vue"
    return `A page of the app: ${/^index$/i.test(screen) ? topic : wordsOf(about)}.${shows}`;
  }
  const can = symbols.filter((s) => ["function", "method"].includes(s.kind) && !BY_ITSELF.test(s.name) && doesSomething(s)).map((s) => wordsOf(s.name));
  return `Draws a part of the screen: ${topic}.${can.length ? ` It can ${listedLoosely(can, can.length)}.` : shows}`;
}

function whatItTests(base: string, to: RepoFile[]): RepoFile | undefined {
  const plain = (s: string) => s.toLowerCase().replace(/^test_|[._-]?(tests?|spec)$/, "").replace(/[^a-z0-9]/g, "");
  return to.find((f) => f.parsedBy !== "none" && !isSupporting(f.path) && plain(baseOf(f.path)) === plain(base));
}

const STARTS = /^(main|index|app|server|cli|__main__|program|start|run)$/i;
/** Names for the code of a page that only say that it's code. */
const JUST_CODE = /^(scripts?|main|app|index|code|js|custom|site)$/i;
/** The names that Spring, Android and Apple's apps start with: "PetClinicApplication.java", "MainActivity.kt", "ShopApp.swift". */
export const OPENS_AN_APP = /^(\w*Application\.(java|kt|groovy)|MainActivity\.(java|kt)|AppDelegate\.(swift|m)|\w+App\.swift)$/;
/** A whole program for an Arduino or a board like it. The board runs its "setup" once, and then its "loop" again and again. */
export const isSketch = (file: RepoFile) => /\.ino$/i.test(file.path) && ["setup", "loop"].every((name) => file.symbols?.some((s) => s.name === name));
/** Python and Ruby say so in the file. In the other languages a program starts with "main", whatever the file is called. A header can only have one for trying it out. */
export const isProgram = ({ language, path, symbols, starts }: RepoFile) =>
  !!starts || /^(java|kotlin|scala|c|cpp|c_sharp|visual_basic|go|rust|dart|swift)$/.test(language) && !/\.(h|hh|hpp|hxx)$/i.test(path) && !!symbols?.some((s) => /^([mM]ain|w?WinMain)$/.test(s.name) && (s.kind === "function" || s.kind === "method"));
/** Said after what a file holds. In a window made with Java's tools every form has a "main", but the program opens most of them itself. */
const canRun = (file: RepoFile, { from, onlyProgram }: Around) =>
  !isProgram(file) ? "" : onlyProgram ? " The program starts here." : from.length ? "" : " You can run it on its own.";
const HELPERS = /^(utils?|helpers?|common|shared|misc|tools?)$/i;
/** Code in these folders goes to the visitor's browser as it is. */
const FOR_PAGES = /(^|\/)(public|static|assets|wwwroot)\/(.+\/)?[^/]+\.m?js$/;
/** What any program or class can have. Such a name says nothing about the file it's in. */
const EMPTY_NAMES: Partial<Record<CodeSymbol["kind"], RegExp>> = {
  function: /^_*(main|init|initialize|setup|run|start|handler|exports)$/i, // "module.exports = function () {}"
  method: /^(constructor|new|init|initialize|main)$/i,
};
const says = ({ name, kind }: CodeSymbol) => !EMPTY_NAMES[kind]?.test(name) && !/^(~|operator\b)/.test(name); // "~Shop" cleans up a Shop in C++
/** Puts "_names" last. In Python they're helpers that only the file itself uses. */
const publicFirst = (a: CodeSymbol, b: CodeSymbol) => Number(a.name.startsWith("_")) - Number(b.name.startsWith("_"));

/** Whether a file uses one of these packages by other people. */
const uses = (packages: RegExp) => ({ external }: RepoFile) => external.some((name) => packages.test(name));
const onServer = uses(/^(express|koa|@koa\/.+|fastify|hono|restify|polka|@hapi\/hapi)$/);
const usesOthers = ({ imports, external }: RepoFile) => imports.length > 0 && !external.some((name) => name.startsWith("@hotwired/"));

/** The jobs that files have in most small websites, by their folder or the end of their name. A name that can mean more needs something in the file that proves it. */
const ROLES: [RegExp, string, ((file: RepoFile) => boolean)?][] = [
  [/\.d\.[cm]?ts$/, "Tells TypeScript what other code looks like"],
  [/(^|\/)models\/[^/]+$|[.-]model\.\w+$|[a-z]Model\.\w+$/, "Describes what the data looks like"],
  [/(^|\/)routes\/(api\/|v\d+\/)*[^/]+$|[.-]routes?\.\w+$|[a-z]Routes?\.\w+$/, "Says which address leads to which code"],
  [/(^|\/)slices\/[^/]*[aA]pi[^/]*$|[a-z]ApiSlice\.\w+$/, "Gets data from the server, and sends it"],
  [/(^|\/)slices\/[^/]+$|[a-z]Slice\.\w+$/, "Keeps what the app remembers"],
  [/(^|\/)constants\/[^/]+$|[.-]constants\.\w+$|[a-z]Constants\.\w+$|(^|\/)actions\/(action)?types\.\w+$/i, "Holds fixed values"],
  [/(^|\/)routers?\/[^/]+$|(^|\/)router\.\w+$|[.-]router\.\w+$|[a-z]Router\.\w+$/, "Answers what the pages ask the server", ({ imports }) => imports.some((name) => /(^@|\/)trpc(\/|\.js$|$)/.test(name))],
  [/(^|\/)routers\/[^/]+$|(^|\/)router\.\w+$|[.-]router\.\w+$|[a-z]Router\.\w+$/, "Says which address leads to which code", usesOthers],
  [/(^|\/)controllers?\/[^/]+$|[.-]controller\.\w+$|[a-z]Controller\.\w+$/, "Answers requests to the server", usesOthers],
  [/(^|\/)(pages|server)\/api\/|(^|\/)handlers\/[^/]+$/, "Answers requests to the server", (file) => !/(^|\/)handlers\//.test(file.path) || onServer(file)],
  [/(^|\/)reducers\/[^/]+$|[.-]reducers?\.\w+$|[a-z]Reducers?\.\w+$/, "Keeps what the app remembers"],
  [/(^|\/)(stores\/[^/]+|store\.\w+)$|[a-z]Store\.\w+$/, "Keeps what the app remembers", (file) => usesOthers(file) && (!/(^|\/)store\.\w+$/.test(file.path) || uses(/^(redux|@reduxjs\/toolkit|vuex|pinia|zustand|jotai|mobx|recoil|effector|nanostores)$/)(file))],
  [/(^|\/)(schemas?\/[^/]+|schema\.\w+)$|[.-]schema\.\w+$|[a-z]Schema\.\w+$/, "Describes what the data looks like", uses(/^(mongoose|zod|yup|joi|valibot|sequelize|typeorm|drizzle-orm|superstruct)$/)],
  [/(^|\/)validat(ions?|ors?)\/[^/]+$|[.-]validat(ion|or)s?\.\w+$|[a-z]Validat(ion|or)s?\.\w+$/, "Says which input is allowed", uses(/^(joi|@hapi\/joi|zod|yup|valibot|ajv|express-validator|validator|celebrate)$/)],
  [/(^|\/)middlewares?\/[^/]+$|[.-]middleware\.\w+$|[a-z]Middleware\.\w+$/, "Runs before a request is answered", uses(/^(express|koa|helmet|cors|passport|jsonwebtoken|multer|morgan)([-/].*)?$/)],
  [/(^|\/)app\.\w+$/, "Puts the server together", onServer],
  [/(^|\/)theme\.\w+$/, "Says which colours, fonts and sizes the app uses"],
  [/(^|\/)styles?\.\w+$|[.-]styles?\.\w+$|[a-z]Styles?\.\w+$/, "Says how things look"],
];
/** Nothing but values: "data.js", "data/products.js". It uses no other file of the project. */
const DATA = /(^|\/)data(\.\w+|\/[^/]+)$/;
const ROLE_IN_NAME = /(?:[-_.]|(?<=[a-z]))(models?|routes?|(api)?[-_]?slice|constants?|router|controllers?|reducers?|store|schema|validat(ion|or)s?|middleware|styles?)$/i;
/** "errorMiddleware.js" and "notFound.js" come after the code that should have answered. */
const WHEN_WRONG = /^(api |global |async )?(errors?|exceptions?)( handl(er|ing))?$|^not found$/;
const unlessWrong = (says: string, about: string) => (says === "Runs before a request is answered" && WHEN_WRONG.test(about) ? "Answers when something goes wrong with a request" : says);
/** A name that says no more than the job itself. The folder can say more: "Form/styles.js". */
const ONLY_THE_ROLE = /^(routes?|models?|constants?|router|controllers?|reducers?|stores?|schemas?|validat(ion|or)s?|middlewares?|styles?|theme|data|app|global(s|-private)?|env|shims?|internal|public|typings|types|index)$/i;
/** Folders that are in every project. */
const SAYS_NOTHING = /^(src|app|lib|client|frontend|backend|server|web|utils?|components?|assets|styles?|setup|final|starter|data|types)?$/i;
/** What Django makes for every part of a site: "admin.py", "models.py" and "views.py", with only a comment in them. */
const DJANGO: Record<string, [string, string]> = {
  admin: ["Says what the site's admin pages show.", "Would say what the site's admin pages show"],
  models: ["", "Would describe what the data looks like"],
  views: ["", "Would hold the pages of this part of the site"],
};

/** These say more than the names of the functions alone: "getGoals" and "setGoal" in "controllers/goalController.js". */
const ALSO_WITH_NAMES = /^(Answers requests|Runs before|Says which|Keeps what)/;
/** "PrivateRoute.js" shows a page or not, "useRouter.js" is a helper, and a "progressEventReducer.js" has nothing to do with what the app remembers. */
function hasAnotherRole(path: string): boolean {
  const name = nameOfFile(path), folders = path.slice(0, -name.length);
  return /^use[A-Z]/.test(name) || /[rR]oute(r|s|rs)?\.\w+$/.test(name) && !/(^|\/)route(r)?s\//.test(folders) || /[rR]educers?\.\w+$/.test(name) && !/(^|\/)reducers\//.test(folders);
}
/** What the tools call, and what every file of this kind has. */
const NOT_SAID = /^(use|handle|handler|invoke|query)$/;
function roleWithNames(file: RepoFile): { says: string; about: string; tells: boolean } | undefined {
  const base = baseOf(file.path);
  if (!["javascript", "typescript"].includes(file.language) || ONLY_THE_ROLE.test(base) || hasAnotherRole(file.path)) return undefined;
  const says = ROLES.find(([where, , proves]) => where.test(file.path) && (!proves || proves(file)))?.[1];
  return says && ALSO_WITH_NAMES.test(says) ? { says, about: base.replace(ROLE_IN_NAME, ""), tells: true } : undefined;
}

/** The job of a file in which nothing has a name: "models/User.js", "userRoutes.js", "slices/cartSlice.js". It starts with a verb. */
export function roleOf(file: RepoFile, leadsOn: boolean): string | undefined {
  const base = baseOf(file.path);
  if (file.parsedBy === "none" || !file.bytes || outerSymbols(nameOfFile(file.path), file.symbols ?? []).some(says)) return undefined;
  if (file.language === "python" && Object.hasOwn(DJANGO, base)) {
    const [full, empty] = DJANGO[base];
    return file.lines <= 5 && !leadsOn ? `${empty}, but there's nothing in it yet.` : full || undefined;
  }
  if (!["javascript", "typescript"].includes(file.language) || (base === "index" && !/\.d\.[cm]?ts$/.test(file.path))) return undefined;
  if (/^(db|database|mongo(db)?|mongoose|prisma)$/i.test(base)) return "Connects the code to the database.";
  const isData = DATA.test(file.path) && (file.importedBy > 0 || base === "data") && !leadsOn && !/(^|\/)api\//.test(file.path) && !file.external.some((name) => /^(zod|react|vue)$/.test(name));
  const role = ROLES.find(([where, , proves]) => where.test(file.path) && (!proves || proves(file)))?.[1] ?? (isData ? "Holds data that's written in the code" : undefined);
  const folder = folderOf(file.path), ofFolder = /^(types|styles?)$/i.test(base) && !SAYS_NOTHING.test(folder) ? `${wordsOf(folder)}${base === "types" ? " types" : ""}`.replace(/^actions types$/, "action types") : "";
  const about = ONLY_THE_ROLE.test(base) ? ofFolder : wordsOf(base.replace(ROLE_IN_NAME, ""));
  return role && `${unlessWrong(role, about)}${about ? `: ${about}` : ""}.`;
}

const SEEN = { window: "window of the app", screen: "screen of the app", part: "Draws a part of the screen", game: "Controls a part of the game" };
/** What a name says about the kind of file, and not about the file: "LoginFrame", "frmLogin", "MainActivity", "Form1". */
const KIND_IN_NAME = {
  window: /^([Jj]?[Ff]rame|[Ff]rm|[Jj]?[Dd]ialog|[Dd]lg|[Ff]orm|[Ww]indow)(?=[A-Z_]|\d*$)|(?<=.)[-_]?(J?(Internal)?Frame|j?frame|[Ww]indow|J?Dialog|GUI|Gui|gui|(?<=[a-z])(UI|[Ff]rm))\d*$|^(New)?J?(Frame|Form|Window|Dialog)\d*$/,
  screen: /(?<=.)[-_]?(Activity|(UI|Table|Collection)?ViewController|(?<!splash[-_]?)[Ss]creen|[Pp]age|View)$/,
  part: /(?<=.)[-_]?(Fragment|View|Widget|Panel)$/,
  game: /(?<=.)[-_]?((Mono)?Behaviou?r|Script)$/,
};
/** The tools call these themselves: "build" in Flutter, "onCreate" in Android, "Update" in Unity. */
const CALLED_BY_ITSELF = /^(build|create(State|View)|(init|did)(State|\w*Dependencies)|dispose|body|on[A-Z]\w*|On[A-Z]\w*|Start|Update|FixedUpdate|LateUpdate|Awake|Reset|initComponents?|setupUi|InitializeComponent|view(Did|Will)\w+|paint(Component|Event)?|(action|state|item|value)(Performed|Changed)|(key|mouse|window|focus)[A-Z]\w+|newInstance|new_instance|prepare|run|setVisible)$/;
/** In SwiftUI the parts of a screen look like things that it can do: "searchField", "emptyState". */
const A_PART = /(Field|View|State|Button|Results?|Label|List|Header|Footer|Section|Row|Content|Bar|Text|Image|Icon)$/;
/** In C# and Visual Basic, what happens to a window or to something in it: "FrmBooks_Load", "txtSearch_TextChanged". */
const AN_EVENT = /_(Load|Shown|Paint|Tick|Enter|Leave|Resize|\w*(Changed|Changing|Press|Down|Up|Closing|Closed|Activated|Validating|Validated|Completed|DoWork))$/i;
/** What happens when someone clicks: "btnSaveActionPerformed" saves, and "jButton1ActionPerformed" doesn't say what it does. */
const ON_A_CLICK = /_?(ActionPerformed|MouseClicked|MouseReleased|(Double)?[Cc]lick(ed)?)$/;
/** Not every name that starts with a verb does something: "ListView1", "CheckBox2". */
const A_CONTROL = /^(list(view|box)|check(ed)?(list)?box)\d*$/i;
const A_BUTTON = /^(?:j?(?:btn|button|bt|menu|mnu|label|lbl)(?=[A-Z_\d]|$))?_?(.*?)_?(?:(?:btn|button)\d*)?_?$/i;

/** A window, a screen, a part of one, or something in a game. The class that it's built on says so. */
function forTheScreen(file: RepoFile, kind: NonNullable<RepoFile["onScreen"]>): string {
  const fileName = nameOfFile(file.path), symbols = file.symbols ?? [];
  // In Godot the whole file is one class, and what stands in it is only a part.
  const named = file.language === "gdscript" ? undefined : mainSymbol(fileName, symbols), main = named?.kind === "class" || /^[A-Z]/.test(named?.name ?? "") ? named : undefined; // in Android, "HomeScreen" can be a function
  // Python files often hold a "MainWindow", and then the file's name says more.
  // "widgets.py" with a class for each of them.
  const parts = outerSymbols(fileName, symbols).filter((s) => says(s) && /^[A-Z]/.test(s.name) && (s.kind === "class" || s.kind === "function"));
  if (!main && kind === "part" && parts.length > 1) return `Draws parts of the screen: ${listed(parts.map((s) => wordsOf(s.name)))}.`;
  const names = [main?.name ?? "", baseOf(file.path)].filter(Boolean).map((name) => wordsOf(name.replace(KIND_IN_NAME[kind], "")));
  const isWhole = kind === "window" || kind === "screen";
  const topic = names.find((name) => /\p{L}{2}/u.test(name) && !/^(main|app|index)$/.test(name)) ?? (isWhole ? undefined : wordsOf(baseOf(file.path)));
  const isMain = !topic && names.includes("main");
  const what = isWhole ? `${isMain ? "The main" : "A"} ${SEEN[kind]}` : SEEN[kind];
  const does = symbols.filter((s) => (s.kind === "function" || s.kind === "method") && says(s) && !/^[_#]/.test(s.name) && (!s.in || main?.kind !== "class" || s.in === main.name) && s !== main && s.name !== main?.name && !CALLED_BY_ITSELF.test(s.name) && !(/^(c_sharp|visual_basic)$/.test(file.language) && AN_EVENT.test(s.name)));
  const can = does.map((s) => (ON_A_CLICK.test(s.name) ? { ...s, name: A_BUTTON.exec(s.name.replace(ON_A_CLICK, ""))![1] } : s)).filter((s) => s.name && !A_CONTROL.test(s.name) && (kind === "game" ? playsAPart(s) : doesSomething(s)) && !(file.language === "swift" && A_PART.test(s.name)));
  const own = [...can.filter((s) => s.in), ...can.filter((s) => !s.in)].map((s) => wordsOf(s.name));
  // "login: It can login" and "It can clear" tell nothing new.
  const listing = [...new Set(own)].filter((name, _, all) => name !== topic && (all.length > 1 || !/^(clear|update|move|set|get|start|stop|connect|open|close|show|hide|display|refresh|reset|load)$/.test(name)));
  return `${what}${topic ? `: ${topic}` : ""}.${listing.length ? ` It can ${listedLoosely(listing, listing.length)}.` : ""}`;
}

/** What the functions, classes and roads say. */
function byContents(file: RepoFile, { to, from }: Around): string {
  const base = baseOf(file.path);
  const folder = folderOf(file.path);
  const everything = outerSymbols(nameOfFile(file.path), file.symbols ?? []);
  const outer = everything.filter(says).sort(publicFirst);
  const leads = to.filter((f) => !isUnread(f)).map(shortName);
  /** What it's about, by its name. A file that's called "index" or "utils" is about its folder, and "json/src/main.rs" is about "json". */
  const about = folder === "src" ? folderOf(file.path.slice(0, -nameOfFile(file.path).length - 1)) : folder;
  const topic = wordsOf(/^(index|mod|lib|main|__init__|__main__|types?|constants?|utils?|helpers?)$/i.test(base) && about ? about : base) || nameOfFile(file.path);

  if (["vue", "svelte", "astro"].includes(file.language) && file.parsedBy !== "none") return partInAFile(file);
  // In C and C++, "shop.h" says what there is, and "shop.cpp" how it works.
  const works = /\.(h|hh|hpp|hxx)$/i.test(file.path) && from.find((f) => baseOf(f.path) === base && /\.(c|cc|cpp|cxx)$/i.test(f.path) && f.symbols?.length);
  if (works) {
    const itself = mainSymbol(nameOfFile(file.path), file.symbols ?? []);
    if (itself?.kind === "class") return `Says what ${wordsOf(itself.name)} has and can do. The code for it is in ${nameOfFile(works.path)}.`;
    return `Says what other files can use from ${nameOfFile(works.path)}${outer.length ? `, such as ${inside(file)}` : ""}.`;
  }
  if (isSketch(file)) {
    const does = outer.filter((s) => s.kind === "function" && s.name !== "loop" && doesSomething(s)).map((s) => wordsOf(s.name));
    return `A program for an electronics board, such as an Arduino: ${topic}.${does.length ? ` It can ${listedLoosely(does, does.length)}.` : ""}`;
  }
  // In a game made with Godot a scene starts it, whatever the scripts are called.
  if (!/^(gdscript|visual_basic)$/.test(file.language) && (STARTS.test(base) || OPENS_AN_APP.test(nameOfFile(file.path))) && !from.length && leads.length) return `Where the program starts. It leads to ${listed(leads, 3)}.`;
  if (file.onScreen) return forTheScreen(file, file.onScreen);
  if (file.language === "gdscript") {
    const does = outer.filter((s) => s.kind === "function" && !s.name.startsWith("_") && playsAPart(s)).map((s) => wordsOf(s.name));
    return `Code of the game, in Godot's own language: ${topic}.${does.length ? ` It can ${listedLoosely(does, does.length)}.` : ""}`;
  }
  const isConfig = /[.-]config\.[cm]?[jt]s$|[a-z]Config\.[cm]?[jt]s$/.test(file.path); // "app.config.ts" doesn't start the app
  const settings = isConfig || /(^|\/)(config|configs|initializers)\//i.test(file.path);
  const starts = !/\.d\.[cm]?ts$/.test(file.path) && (STARTS.test(base) && (base !== "index" || /^(src|server|backend|bot|cli|public)?$/i.test(folder)) || OPENS_AN_APP.test(nameOfFile(file.path))) && !from.length;
  // Java and C# need a class around it: "class Main" with only a "main" in it.
  const onlyStarts = !outer.length || everything.length === 1 && (file.symbols ?? []).every(({ name }) => /^main$/i.test(name) || name === base);
  if (starts && onlyStarts && file.parsedBy !== "none" && file.bytes && !settings && !isComponent(file) && !FOR_PAGES.test(file.path)) return isProgram(file) ? "The program starts here." : /(^|\/)index\.php$/.test(file.path) ? "The web server opens this file first when someone visits the site." : "Judging by its name, the program starts here.";
  const pages = from.filter((f) => f.language === "html").map((f) => nameOfFile(f.path));
  const onPages = pages.length && pages.length === from.length ? `the page${pages.length > 1 ? "s" : ""} ${listed(pages, 2)}` : !from.length && FOR_PAGES.test(file.path) ? "the site's pages" : "";
  if (!outer.length && file.parsedBy !== "none" && file.bytes && !settings) {
    if (onPages) return `Code that runs on ${onPages}${JUST_CODE.test(base) ? "" : `, judging by its name about: ${topic}`}.${leads.length ? ` It leads to ${listed(leads, 3)}.` : ""}`;
    if (base === "index" && folder && !leads.length && !everything.length && !isComponent(file)) return /^(constants?|consts?)$/i.test(folder) ? "Fixed values that other files use." : `The front door of the folder ${folder}.`;
  }
  if (base === "__init__") return leads.length ? `The front door of the folder ${folder}. Behind it: ${listed(leads)}.` : `Makes the folder ${folder || "it's in"} a package that other Python code can use.`;
  const role = !isTestFile(file.path) && roleOf(file, leads.length > 0);
  if (role) return `${role}${leads.length ? ` It leads to ${listed(leads, 3)}.` : ""}`;
  if (!outer.length && everything.length) return `The code for ${topic}.`;
  if (!outer.length) {
    if (/^(index|mod|lib)$/.test(base) && leads.length) return `The front door of the folder ${folder || "it's in"}. Behind it: ${listed(leads)}.`;
    if (["yaml", "toml"].includes(file.language) || (file.language === "json" && /config|settings?|options/i.test(file.path))) return `Settings: ${topic}.`;
    if (file.language === "json") return `Facts for the code or a tool to read: ${topic}.`;
    if (file.language === "sql") return `Commands for the database: ${topic}.`;
    if (file.language === "shell") return `A script to run by hand: ${topic}.`;
    if (isComponent(file)) return pageInReact(file, []) ?? `Draws a part of the screen: ${topic}.`;
    if (/^(constants?|consts?|config|settings|env)$/i.test(base)) return `Fixed values and settings${folder ? ` for ${wordsOf(folder)}` : ""}.`;
    if (settings) return `Settings: ${topic.replace(/(?<=.) config$/, "")}.`;
    if (!file.bytes) return "An empty file.";
    if (HELPERS.test(base) && ["javascript", "typescript"].includes(file.language)) return `Small things that other files share.${leads.length ? ` It leads to ${listed(leads, 3)}.` : ""}`;
    return `Judging by its name, it's about: ${topic}.${leads.length ? ` It leads to ${listed(leads, 3)}.` : ""}`;
  }
  const contents = inside(file);
  const main = [mainSymbol(nameOfFile(file.path), file.symbols ?? [])].find((s) => s && says(s));
  const all = file.symbols ?? [];
  const inDjango = jobInDjango(file, listed(outer.filter((s) => s.kind !== "type").map((s) => wordsOf(s.name.replace(/(?<=.)(View|Serializer)$/, "")))));
  if (inDjango) return inDjango;
  const job = isTestFile(file.path) ? undefined : jobOf(file, main) ?? roleWithNames(file);
  if (job) {
    const can = all.filter((s) => (main?.kind === "class" || main?.kind === "type" ? s.in === main.name && !/^[_#]/.test(s.name) && s.name !== main.name : !s.in && s.kind !== "type") && says(s) && doesSomething(s) && !NOT_SAID.test(s.name)).map((s) => wordsOf(s.name.replace(/(?<=.)_?Controller$/, "")))
      // A model in Laravel or Rails has a "post" because it belongs to one. And "order create reducer" is a thing.
      .filter((name) => !/ reducer$/.test(name) && (!job.says.startsWith("Describes") || name.includes(" ")));
    return `${unlessWrong(job.says, wordsOf(job.about))}${job.about ? `: ${wordsOf(job.about)}` : ""}.${job.tells && can.length ? ` It can ${listedLoosely(can, can.length)}.` : ""}`;
  }
  if (outer.every((s) => s.kind === "type")) {
    const mustDo = main && (/Interface$|Protocol$/.test(main.name) || all.some((s) => s.in === main.name && s.kind === "method"));
    return mustDo ? `Describes what every ${wordsOf(main.name.replace(/(?<=.)(Interface|Protocol)$/, ""))} must be able to do.` : `Describes what the data looks like: ${contents}.`;
  }
  if (/^(models|entities)$/i.test(base) && outer.every((s) => s.kind === "class")) return `Describes what the data looks like: ${contents}.`;
  if (outer.every((s) => s.kind === "part")) return `Draws a page with these parts: ${contents}.`;
  if (drawsOnScreen(file, outer)) return pageInReact(file, outer) ?? `Draws a part of the screen: ${contents}.`;
  // "script.js" says nothing, but its page does.
  const page = JUST_CODE.test(base) && onPages;
  const code = page && !main ? `Code that runs on ${page}` : `The code for ${main ? wordsOf(main.name) : topic}${page ? `, on ${page}` : ""}`;
  if (HELPERS.test(base)) return `Small helpers for other files: ${contents}.`;
  if (outer.every((s) => s.kind === "function") && outer.some(isHook)) return `A React helper (a "hook") for: ${contents}.`;
  if (outer.every((s) => s.kind === "function" && doesSomething(s))) return page ? `Code that runs on ${page}: ${contents}.` : `What it does: ${contents}.`;
  if (outer.every((s) => s.kind === "function" && /^(is|has|can|should)(?=[A-Z_])/.test(s.name))) return `Answers yes or no: ${contents}.`;

  // A class can do what its methods do. Other files can do what their functions do.
  const inMain = main?.kind === "class" ? all.filter((s) => s.in === main.name && !/^[_#]/.test(s.name) && s.name !== main.name && says(s)) : []; // in Java, "ReturnBook" makes one, and doesn't return a book
  const does = main?.kind === "class" ? inMain : outer.filter((s) => s.kind !== "type" && s !== main);
  const can = does.filter((s) => s.kind !== "class" && doesSomething(s)); // a "RetryMarker" is a thing
  if (can.length * 3 >= does.length && can.length) {
    const names = [...can, ...does.filter((s) => !can.includes(s))].map((s) => wordsOf(s.name));
    // "It can create, and more" keeps to itself what the rest is.
    return can.length === 1 && new Set(names).size > 1 ? `${code}, with ${listed(names)}.` : `${code}. It can ${listedLoosely(names, can.length)}.`;
  }
  return main || !contents ? `${code}.` : `${code}, with ${contents}.`;
}

const isHook = (s: CodeSymbol) => /^use[A-Z]/.test(s.name);
const playsAPart = (s: CodeSymbol) => doesSomething(s) || DOING_IN_A_GAME.has(wordsOf(s.name).split(" ")[0]);
const doesSomething = ({ name }: CodeSymbol) => DOING.has(wordsOf(name).split(" ")[0]) && !/^(init|setup|run|main)$/i.test(name.replace(/^init.*/, "init")) || /^run$/i.test(name);
const isComponent = ({ language, draws }: RepoFile) => ["vue", "svelte", "astro", "tsx"].includes(language) || !!draws;
/** In React, a part of the screen has a name with a capital. A file can also hold only a helper for one. */
const drawsOnScreen = (file: RepoFile, outer: CodeSymbol[]) => isComponent(file) && (!["tsx", "javascript"].includes(file.language) || outer.some((s) => s.kind !== "type" && /^[A-Z]/.test(s.name)));

/** "screens/CartScreen.js" → "A page of the app: cart." What else the file draws comes after it. */
function pageInReact({ path, language }: RepoFile, outer: CodeSymbol[]): string | undefined {
  const page = /^(tsx|javascript)$/.test(language) ? pageOfApp(path) : undefined;
  if (!page) return undefined;
  const short = (name: string) => wordsOf(name).replace(/(?<=.) (page|screen|view)$/, ""), inOne = (words: string) => words.toLowerCase().replaceAll(" ", "");
  // In "signin.tsx" the name of the function has the capitals: "SignIn".
  const about = outer.map((s) => short(s.name)).find((name) => inOne(name) === inOne(short(page))) ?? short(page), isAbout = (said: string) => inOne(said).includes(inOne(about)) || inOne(about).includes(inOne(said));
  const also = outer.filter((s) => s.kind !== "type" && /^[A-Z][a-z]/.test(s.name) && !/(Props|Context|Styles?)$|^(Home|Index|Page|App)(Page)?$/.test(s.name)).map((s) => wordsOf(s.name)).filter((name) => !isAbout(name));
  return `A page of the app: ${about}.${also.length ? ` It also draws: ${listed(also)}.` : ""}`;
}

/** The most telling names in a file, as words. Types say less than the code that uses them. Empty when none says anything. */
function inside(file: RepoFile): string {
  // Godot calls "_ready" and "_process" itself, in nearly every script.
  const outer = outerSymbols(nameOfFile(file.path), file.symbols ?? []).filter((s) => says(s) && !(file.language === "gdscript" && s.name.startsWith("_"))).sort(publicFirst);
  const code = outer.filter((s) => s.kind !== "type");
  const draws = drawsOnScreen(file, outer);
  const main = mainSymbol(nameOfFile(file.path), file.symbols ?? []);
  const names = (code.length ? code : outer).filter((s) => !draws || /^[A-Z]/.test(s.name));
  if (main) names.sort((a, b) => Number(b === main) - Number(a === main));
  return listed((names.length ? names : outer).map((s) => (isHook(s) ? wordsOf(s.name.slice(3)) : wordsOf(s.name))));
}
