// Rules for which files become buildings in the city.
import type { RepoMap, SourceFile } from "./types.ts";
import { nameOfFile } from "./words.ts";

export const LIMITS = {
  /** Biggest single file to read. Bigger files are usually generated or data. */
  maxFileBytes: 1_000_000,
  /** Most files mapped per repo. With more than this, we pick the ones that say the most. */
  maxFiles: 5_000,
  /** Most files to look at in a picked folder. Asking the browser for each one takes time. */
  maxFound: 20_000,
  /** Media has its own limit, so a folder full of photos can't crowd out the code. */
  maxMediaFiles: 2_000,
  /** Biggest download accepted, compressed. */
  maxArchiveBytes: 150_000_000,
  /** Biggest repo accepted once unpacked. A tiny archive can be built to unpack into many gigabytes. */
  maxUnpackedBytes: 600_000_000,
  /** Most text to read from one project. Nearly all of them have less than a tenth of this. */
  maxTextBytes: 100_000_000,
  /** Most files to remember by name only, in case a page links to them. */
  maxLeftOut: 10_000,
  /** Most folders inside each other. Long Java projects have about 15. */
  maxDeep: 30,
};

/** A file we don't read, remembered by name in case a page links to it. */
export interface LeftOut {
  path: string;
  size: number;
}

const LINKABLE = /\.(html?|css|m?js|pdf|docx?|xlsx?|pptx?|epub|zip)$/i;

/** True for the kinds of files a web page links to. */
export const canBeLinked = (path: string) => LINKABLE.test(path) || mediaKind(path) !== undefined;

const CODE = /\.(html?|jsp|phtml|cshtml|razor|aspx|erb|s?css|less|[cm]?[jt]sx?|vue|svelte|astro|py|go|java|kts?|scala|rs|rb|cs?|h|cpp|cc|ino|php|swift|dart|gd)$/i;

/** Some repos hold only a finished website, in a folder like "dist" or "docs/api". Leaving that out would leave an empty map. */
export function isOnlyABuild(files: { path: string }[], leftOut: LeftOut[]): boolean {
  return leftOut.some((f) => /\/index\.html?$/i.test(f.path)) && !files.some((f) => CODE.test(f.path));
}

/** Instructions that people install for a coding tool, often the same ones for four tools: ".agents/skills/design/SKILL.md". */
export const isInstalledSkill = (path: string) => /(^|\/)\.[\w-]+\/skills\//i.test(path);
/** Where the instructions themselves are the project, there's hardly any code around them. */
export const isAboutSkills = (files: { path: string }[], found: { path: string }[]) =>
  found.some((f) => isInstalledSkill(f.path)) && files.filter((f) => CODE.test(f.path)).length < 3;

const SKIP_FILES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "Cargo.lock", "poetry.lock",
  "Gemfile.lock", "composer.lock", "go.sum", "Podfile.lock", "pubspec.lock", ".DS_Store",
]);

/** Files shown as small buildings. Only their names and sizes are used: they're never opened. */
const MEDIA_EXT = new Map(Object.entries({
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", avif: "image", svg: "image", ico: "image", bmp: "image",
  ai: "image", psd: "image", sketch: "image", fig: "image", xcf: "image", eps: "image", // design files
  mp4: "video", mov: "video", webm: "video",
  mp3: "audio", wav: "audio", ogg: "audio",
  woff: "font", woff2: "font", ttf: "font", otf: "font", eot: "font",
}));

export const MEDIA_EXTENSIONS = [...MEDIA_EXT.keys()];

/** "image", "video", "audio" or "font", or undefined when the file isn't media. */
export function mediaKind(path: string): string | undefined {
  return MEDIA_EXT.get(path.slice(path.lastIndexOf(".") + 1).toLowerCase());
}

/** Endings of files that are never text. Only the part after the last dot is looked up. */
export const BINARY_EXTENSIONS: readonly string[] = [
  "tiff", "svgz", "avi", "pdf", "zip", "gz", "tgz", "rar", "7z", "jar", "war", "class",
  "so", "dll", "dylib", "exe", "bin", "wasm", "pyc",
  "lockb", "sqlite", "db", // .min.js, .min.css and .map have a rule of their own in skipsFile
];
const BINARY_EXT = new Set(BINARY_EXTENSIONS);

/** Pages with gaps in them, which a server or a site maker like Jekyll fills in. */
export const FILLED_IN = /\.(blade\.php|erb|haml|slim|hbs|handlebars|ejs|pug|jade|njk|jinja2?|j2|tmpl|liquid|mustache|twig|gohtml|cshtml|vbhtml|razor|aspx|ascx|master|jspf?|tagx?|phtml|ftlh?)$|(^|\/)[Vv]iews\/.+\.php$/;
/** "package.json.hbs" and "theme.gemspec.erb" have gaps too, but what comes out is another file and no page. For those, this is its name: "package.json". */
export const filledInto = (path: string): string | undefined =>
  /(?:^|\/)(\.[\w.-]+|[^/]+\.(?:jsonc?|ya?ml|toml|xml|svg|rss|atom|md|mdx|markdown|txt|[cm]?[jt]sx?|vue|svelte|s?css|sass|less|rb|gemspec|py|go|rs|java|kt|cs|sh|sql|env|conf|cfg|ini|csv))\.(?:erb|hbs|handlebars|ejs|njk|jinja2?|j2|tmpl|tpl|liquid|mustache|twig)$/i.exec(path)?.[1];
/** A layout that goes around many pages, and a part such as the menu that many pages take in. */
export const pageRole = (path: string): "layout" | "part" | undefined =>
  !FILLED_IN.test(path) && !/\.html?$/.test(path) ? undefined
    : /(^|\/)views\/(.+\/)?(_?(main_?)?(template|layout)s?|master)\.php$/i.test(path) ? "layout"
    : /(^|\/)fragments?\/(?!(.+\/)?_?(base|layout)\.)|(^|\/)WEB-INF\/tags\/(?!(.+\/)?layout\.)|(^|\/)(header|footer|nav|navbar|sidebar|topbar)\.\w+$|(^|\/)views\/.*(header|footer|navbar|sidebar|topbar)\.php$|(^|\/)Shared\/(?!_?(\w*Layout(Page)?|Error|View\w+)\.)[^/]+\.(cshtml|vbhtml|razor)$|Partial\.(cshtml|vbhtml)$/i.test(path) ? "part"
    : /(^|\/)(_includes\/(?!layouts\/)|(includes|_?partials?|_widgets?|snippets|sections|_?shortcodes|_markup)\/)|(^|\/)([Vv]iews|templates)\/(.+\/)?[Cc]omponents\/|(^|\/)_(?!base|[Ll]ayout|View(Start|Imports)|Imports)[^/]+$/.test(path) ? "part"
    : /(^|\/)_?layouts?\/|(^|\/)src\/app\.html$|(^|\/)(views|templates|WEB-INF\/tags)\/(.+\/)?_?(base|layout)\.[\w.]+$|(^|\/)(_|\w+)Layout(Page)?\.(cshtml|vbhtml|razor)$|\.master$/.test(path) ? "layout" : undefined;

/** What stands beside the pages of an app, or in one: "pages/home/components/Hero.jsx", "pages/CartItem.jsx", "pages/useCart.js". */
const IN_A_PAGE = /(^|\/)(_[^/]*|api|components?|partials|parts|sections|elements|widgets|wrappers|modals|dialogs|hooks|utils|helpers|styles?|lib|contexts?|store)\/|(^|\/)use[A-Z]\w*\.\w+$|(form|button|card|modal|dialog|drawer|item|row|cell|column|block|section|icon|header|footer|nav|navbar|sidebar|bar|menu|input|field|checkbox|select|toggle|switch|slider|tooltip|popup|toast|banner|base|layout|wrapper|container|provider|context|routes?|router|navigator|navigation|skeleton|loader|spinner|styles?|utils|helpers?|chart|graph|table)\.\w+$/i;
/**
 * What a page of an app is about, when its place or its name says that it's one: "pages/Cart.jsx" and "CartPage.tsx" are about the
 * "Cart", and so is "screens/Cart/index.js". "FullScreen" and "NextPage" are a way to look at something and a button.
 */
export function pageOfApp(path: string): string | undefined {
  const [, place, rest = path] = /(?:^|\/)(pages|views|screens)\/(.+)$/i.exec(path) ?? [], base = nameOfFile(path).replace(/\.\w+$/, "");
  const about = base.replace(place ? /(?<=[a-z\d])(Page|Screen|View)$|(?<=.)[-_](page|screen|view)$/ : /(?<=[a-z\d])(Page|Screen)$|(?<=.)[-_](page|screen)$/, "");
  if (/^(app|main|error|_\w+|\[.*)$/i.test(base) || /(full|off|split|next|prev|previous|per|sub)$/i.test(about)) return undefined;
  if (!place) return about !== base && /\.[jt]sx$/.test(path) && !/(^|\/)(wrappers|styles?)\//i.test(path) ? about : undefined; // "models/status_page.js" keeps something about a page
  if (about === base && IN_A_PAGE.test(rest)) return undefined;
  return /^index$/i.test(base) ? (rest.split("/").at(-2) ?? "home") : about;
}

/** What a site sends by email looks like a page, but nobody opens it in a browser. In "admin/mails/edit.html.erb" people write one. */
export const isEmail = (path: string) =>
  (FILLED_IN.test(path) || /\.(html?|mjml|txt)$/.test(path)) && !/(^|\/)_?(index|show|edit|create|new|list|details?|view|inbox|sent|drafts?|compose|settings|form)\.\w/i.test(path)
  && /(^|\/)(emails?|e-mails?|email[-_]templates?|mailers?|views\/\w+mailer)\/|(^|\/)mails?\/(.+\/)?[^/]*(mail|reset|confirm|verif|welcome|activat|invit|notif|password)[^/]*$/i.test(path);

/** True for files we don't read: images and other media, and the ones that are only here because a page links to them. */
export const isUnread = (file: { path: string; unread?: boolean }) => !!file.unread || mediaKind(file.path) !== undefined;

/** What Unity and Godot write next to every file of a game: "Player.cs.meta", "Sprites.meta", "coin.png.import" and "player.gd.uid". */
const NOTES_OF_A_GAME = /\.meta$|\.\w+\.(import|uid|flags)$/;

/** True when a file should not be read. It can still get on the map by name, when a page links to it. */
export function skipsFile(path: string, size: number): boolean {
  const fileName = path.slice(path.lastIndexOf("/") + 1);
  if (SKIP_FILES.has(fileName)) return true;
  if (mediaKind(path)) return false; // any size is fine, because media is never opened
  if (size > LIMITS.maxFileBytes) return true;
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".min.js") || lower.endsWith(".min.css") || lower.endsWith(".map") || NOTES_OF_A_GAME.test(lower)) return true;
  const dot = lower.lastIndexOf(".");
  if (dot !== -1 && BINARY_EXT.has(lower.slice(dot + 1))) return true;
  return false;
}

/** How much of a file to look at before calling it text. */
export const FIRST_BYTES = 8000;

/** Files with a zero byte near the start are binary, whatever their name says. */
export function looksBinary(data: Uint8Array): boolean {
  const n = Math.min(data.length, FIRST_BYTES);
  for (let i = 0; i < n; i++) if (data[i] === 0) return true;
  return false;
}

const SAMPLES = /(^|\/)(__)?(fixtures?|snapshots?|testdata|test-data|test_data|baselines?|golden|generated|third[-_]?party|locales?|i18n)(__)?\//i;

// The word often stands at the end of a longer name: "runtime-tests", "MyApp.UnitTests", and "src/jvmTest" in Kotlin.
// "latest" and "mockwebserver" are something else. In front, as in "test-d", it only counts for a folder at the top:
// "packages/test-runner" can be what the project makes.
// "integration" at the top holds tests of the parts together, as in Angular and NestJS.
const TEST_FOLDER = /(^|\/)([^/]*[-_. ])?tests?_*\/|^(tests?[-_][^/]*|integration)\/|(^|\/)src\/(.+\/)?tests?[-_](utils?|helpers?|support)\//i;
const TEST_FOLDER_IN_ONE_WORD = /([a-z0-9.]|UI|OS)Tests\/|(^|[/.])Test[A-Z]\w*\/|(^|\/)src\/(test|[a-z]\w*Test)([A-Z]\w*)?\//;
const TEST_FILE = /(^|\/)(tests?|specs?)(\/|$)|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+$/i;
/**
 * Every app of a Django site has a "tests.py", many a Rust module a "tests.rs", and small packages a "test.js" at the top.
 * Python's "test.py" often tries out a trained model, and "routers/tests.py" can be the tests that pupils take.
 */
const TESTS_IN_ONE_FILE = /(^|\/)(?<!(^|\/)(settings|config|routers?|routes|views|models|schemas|endpoints|services)\/)tests\.py$|(^|\/)tests?\.rs$|^(packages\/[^/]+\/)?tests?\.[cm]?[jt]s$/;
export const isTestsInOneFile = (path: string) => TESTS_IN_ONE_FILE.test(path);
/** Django writes a "tests.py" for every new app, with only a line that says "Create your tests here". Other toolkits put a sample in it. */
export const isStillWithoutTests = ({ path, lines, symbols, starter }: { path: string; lines: number; symbols?: unknown[]; starter?: string }) =>
  (/(^|\/)tests\.py$/.test(path) && lines <= 5 && !symbols?.length) || (!!starter && isTest(path));
const AROUND_THE_CODE = /(^|\/)([^/]*[-_. ])?(e2e|cypress|fixtures?|testdata|examples?|samples?|playgrounds?|bench(es|suite|marks?|marking)?|docs?|documentation)_*\/|(^|\/)docs[-_][^/]*\/|^(examples?|samples?|demos?|e2e)[-_][^/]*\/|^(demos?|perf|profiling)\/|(^|\/)[^/]*[-_. ]demos?\/|(^|\/)(examples?|docs?)$/i;

/**
 * "src/main/java/org/springframework/samples/petclinic/Owner.java" → "src/main/java/Owner.java". In Java and its
 * relatives the rest is the name of a package. Without this, all code of Spring's best-known app passed for examples.
 */
export const withoutPackage = (path: string) => path.replace(/((^|\/)src\/(\w+\/)?(java|kotlin|scala|groovy)\/).*\//, "$1");

/** Libraries by other people that a project in C or C++ builds itself: the "deps" of Redis and Node. Hugo's "deps/deps.go" is its own. */
const BORROWED = /^(deps|third[-_]?party|3rd[-_]?party|externals?|extern)\/[^/]+\//i;
/** What coding assistants and the package manager Yarn keep in a project. People install most of it, such as ".agents/skills/<name>/scripts/search.py". */
const FOR_A_TOOL = /(^|\/)\.((agents?|claude|codex|cursor|gemini|windsurf|opencode|kiro|roo|junie|trae|factory|devin|qoder|cline|clinerules|grok|kimi|qwen|continue|codeium|augment|goose|yarn)(-plugin)?|github\/(skills|agents|prompts))\//i;
export const isForATool = (path: string) => FOR_A_TOOL.test(path) || isInstalledSkill(path);
export const isBorrowed = (path: string) => BORROWED.test(path) || isForATool(path);

/** True for everything in a folder with tests, also for what only helps them. */
export function isInTests(path: string): boolean {
  const kind = withoutPackage(path);
  return TEST_FOLDER.test(kind) || TEST_FOLDER_IN_ONE_WORD.test(kind);
}

/** "specs/login/design.md" says in words how something should work. Ruby and JavaScript call their tests that, and "spec/fixtures/a.md" is a sample for those. */
const isWritten = (path: string) => /\.(md|mdx|markdown|rst|adoc|txt)$/i.test(path) && !isInTests(path) && !SAMPLES.test(path);

/**
 * "add_lab_test.php" is a page about tests in a hospital. The tests of PHP code are in a folder for them, or called "LabTest.php".
 * And "table_spec.py" says what a table looks like: in Python, Go and their like a test has "test" in its name.
 */
export const onlySoundsLikeATest = (path: string) =>
  isWritten(path) || (/[_-]tests?\.php$|[._-]specs?\.(py|go|rs|java|kts?|cs|c|cc|cpp|h|hpp|swift|dart)$/i.test(path) && !isInTests(path));

const MEASURES = /(^|\/)([\w-]+[-_])?bench(es|marks?|marking)?\/|(^|\/)(tests?|specs?)\/perf(ormance)?\//i;
/** Something in "tests/benchmarks" or "test/perf" says how fast the code is, and not whether it works. */
export const measuresSpeed = (path: string) => MEASURES.test(withoutPackage(path));

/** A test, or something in a folder with tests. */
export const isTest = (path: string) => isInTests(path) || (TEST_FILE.test(withoutPackage(path)) && !onlySoundsLikeATest(path)) || isTestsInOneFile(path);

/**
 * Tests, examples and documents, and borrowed libraries: they aren't how this project works. A folder's path ends in "/".
 * A folder "demo" inside the code is often the project's own demo mode, so only one at the top counts.
 */
export const isSupporting = (path: string) => isTest(path) || (isWritten(path) && TEST_FILE.test(path)) || AROUND_THE_CODE.test(withoutPackage(path)) || isBorrowed(path);

const WEBSITE = /^(website|site|www|homepage)\//i;
/** "immutable-js" and "src/Immutable.js" → "immutable" */
const plainName = (name: string) => name.slice(name.lastIndexOf("/") + 1).toLowerCase().replace(/[-_.](js|ts|py|rb|go|php|java)$/, "").replace(/[^a-z0-9]/g, "");

/** Where a game made with Godot or Unity keeps plugins by other people. */
const PLUGIN = /^(.*\/)?(?:addons\/|Assets\/(?:Plugins\/|(?=(?:TextMesh Pro|Standard Assets|DOTween|Demigiant|LeanTween|Photon|Mirror)\/)))([^/]+)\//;
/** A project can also be about a plugin itself, with a small game to try it out. Then the two share their name. */
function pluginsOf(files: RepoMap["files"], name: string): ((path: string) => boolean) | undefined {
  const games = files.filter((f) => (f.opensGame || f.path.endsWith(".unity")) && !PLUGIN.test(f.path));
  if (!games.length) return undefined;
  return (path) => {
    const [, root = "", plugin] = PLUGIN.exec(path) ?? [];
    return !!plugin && !name.includes(plainName(plugin)) && !plainName(plugin).includes(name) && games.some((f) => f.path.startsWith(root));
  };
}

/** Which files of a game belong to plugins by other people. */
export const pluginsIn = ({ repo, files }: Pick<RepoMap, "repo" | "files">) => pluginsOf(files, plainName(repo.name)) ?? (() => false);

/**
 * Like `isSupporting`, and it also knows the plugins of a game and the website about a library: Retrofit's holds 678 files, more than its code.
 * In other projects the website is the product. Then nothing outside it has the name of the project, as "Retrofit.java"
 * does, no example takes in the project by its name, and it holds no settings of Docusaurus, which only makes sites with documentation.
 */
export function besideTheCode({ repo, files }: Pick<RepoMap, "repo" | "files">): (path: string) => boolean {
  const name = plainName(repo.name), isPlugin = pluginsOf(files, name);
  if (isPlugin) return (path) => isSupporting(path) || isPlugin(path);
  if (!files.some((f) => WEBSITE.test(f.path))) return isSupporting;
  // import { initTRPC } from "@trpc/server", in "examples/minimal/server/index.ts"
  const isOwn = (taken: string) => taken.split("/", 2).some((part, i) => (i === 0 || taken.startsWith("@")) && plainName(part) === name);
  const isAbout = files.some(({ path, imports }) => /^examples?\//i.test(path) && !!name && imports.some((i) => !i.startsWith(".") && isOwn(i))) || files.some(({ path, parsedBy }) =>
    WEBSITE.test(path) ? /^[^/]+\/docusaurus\.config\.\w+$/.test(path) : parsedBy !== "none" && !isSupporting(path) && plainName(path.replace(/\.[^./]+$/, "")) === name);
  return isAbout ? (path) => isSupporting(path) || WEBSITE.test(path) : isSupporting;
}

/**
 * Picks what goes on the map when a project has more files than fit. Sample files for tests leave first,
 * then tests, examples and documents, then the project's texts and data. After that every folder keeps its biggest files, so none disappears.
 * React has 3,700 sample files for one test. Taking files from A to Z would show those, and not React itself.
 */
export function mostTelling<T extends { path: string; size: number }>(files: T[]): T[] {
  const media = files.filter((f) => mediaKind(f.path));
  const code = files.filter((f) => !mediaKind(f.path));
  const bytes = code.reduce((sum, f) => sum + f.size, 0);
  if (code.length <= LIMITS.maxFiles && media.length <= LIMITS.maxMediaFiles && bytes <= LIMITS.maxTextBytes) return files;
  let room = LIMITS.maxTextBytes;
  const kept = new Set([...best(code, LIMITS.maxFiles).filter((f) => f.size <= room && (room -= f.size) >= 0), ...best(media, LIMITS.maxMediaFiles)]);
  return files.filter((f) => kept.has(f));
}

/** What a project is about, and the files that give its packages a name. Without those, the roads between its packages can't be found. */
const SAYS_MOST = /^(packages\/[^/]+\/)?readme(\.\w+)?$|(^|\/)((package|composer|[jt]sconfig([.-][\w.-]{1,40})?)\.json|go\.mod|Cargo\.toml|pubspec\.yaml|pyproject\.toml|setup\.(py|cfg)|project\.godot)$/i;

/** Texts and data in a folder, where a readme says what the folder is for. Medusa has 10,000 such files, most of them alone in a folder, and they left room for less than a tenth of its code. */
const SAYS_LITTLE = /\/(?!readme\.)[^/]+\.(json[5cl]?|csv|tsv|txt|pot?|mdx?|markdown|rst|adoc)$/i;

/** -1 for what says the most, 0 for a project's own code, 1 for its texts and data, 2 for tests, examples and documents, 3 for sample files for tests. */
export const groupOf = (path: string) => (SAMPLES.test(withoutPackage(path)) ? 3 : isSupporting(path) || /(^|\/)demos?\//i.test(path) ? 2 : SAYS_MOST.test(path) ? -1 : SAYS_LITTLE.test(path) ? 1 : 0);

function best<T extends { path: string; size: number }>(files: T[], most: number): T[] {
  const inFolder = new Map<string, number>();
  return [...files]
    .sort((a, b) => b.size - a.size)
    .map((file) => {
      const folder = file.path.slice(0, file.path.lastIndexOf("/") + 1);
      const place = inFolder.get(folder) ?? 0; // 0 for the biggest file in its folder, 1 for the next
      inFolder.set(folder, place + 1);
      return { file, place, group: groupOf(file.path) };
    })
    .sort((a, b) => a.group - b.group || a.place - b.place)
    .slice(0, most)
    .map(({ file }) => file);
}

/** A file from the repo. `data` is left empty for media. */
export interface RawFile {
  path: string;
  data: Uint8Array;
  size: number;
}

/** Turns raw files into text, and leaves out the ones that turn out not to be text. */
export function toSourceFiles(entries: RawFile[]): { files: SourceFile[]; binary: number } {
  const decoder = new TextDecoder(); // works in Node and in the browser
  const readable = entries.filter((e) => !looksBinary(e.data));
  return { files: readable.map((e) => ({ path: e.path, content: decoder.decode(e.data), bytes: e.size })), binary: entries.length - readable.length };
}

/** How a window looks, as the tool that drew it keeps it: "LoginFrame.form" from NetBeans or IntelliJ, "main.ui" from Qt, "Login.resx" from Visual Studio. */
export const isDrawing = (path: string) => /\.(form|ui)$|(?<!(^|\/)resources)\.resx$/i.test(path);
