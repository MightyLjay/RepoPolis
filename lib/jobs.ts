import type { CodeSymbol, RepoFile } from "./types.ts";
import { nameOfFile } from "./words.ts";

/**
 * The jobs of files in the toolkits that most websites and apps are made with. A name can mean more than one thing, so a folder,
 * a package that the file uses, or what's in the file has to prove it.
 */
type Job = {
  says: string;
  /** What to leave out of the name, because the sentence says it already: "PostController" is about posts. */
  kind: RegExp;
  fits: (file: RepoFile, main: CodeSymbol) => boolean;
  /** Whether what it can do says more. Every command has a "handle", and every factory a "definition". */
  tells?: boolean;
  /** The sentence is good on its own when nothing is left of the name. */
  alone?: boolean;
};

const at = (folder: RegExp, ending: RegExp) => ({ path }: RepoFile) => folder.test(path) && ending.test(path);
const usesAny = (packages: RegExp) => ({ external }: RepoFile) => external.some((name) => packages.test(name));
const inSpring = usesAny(/^(org\.springframework|javax\.ws|jakarta\.ws|io\.micronaut|io\.quarkus)/);
const inDotnet = usesAny(/^(Microsoft|System)$/);
const inServlets = usesAny(/^(javax|jakarta)\.servlet/);
const isOneOf = (...languages: string[]) => ({ language }: RepoFile) => languages.includes(language);
const JVM = isOneOf("java", "kotlin"), CLASSES = isOneOf("java", "kotlin", "c_sharp", "php");
/** Folders for what a program keeps: "models/User.java", "Entity/Product.php". */
const KEPT = /(^|\/)(models?|entit(y|ies)|domain|beans?|pojos?|dtos?|view_?models?|payloads?)\//i;
const OF_EVERY_CLASS = /^(toString|equals|hashCode|compareTo|clone|ToString|Equals|GetHashCode|canEqual|__toString|__construct)$/;

/** In a folder for data, these still do something else. What C# keeps in a class isn't on the map, so it can look empty. */
const DOES_MORE = /(Repository|Service|Controller|Context|Exception|Factory|Helper|Manager|Provider|Store|Handler|Validator|Builder|Mapper|Extensions|Seeder|Seed|Utils?)$/;
/** "application_job.rb" holds what all jobs share. */
const SHARED_BY_ALL = /^(application|abstract|base)_?(job|mailer|record|controller)$/i;

/** A class with nothing but values, and ways to read and change them: "getName" and "setName". */
function onlyHolds({ path, symbols = [] }: RepoFile, main: CodeSymbol): boolean {
  if (DOES_MORE.test(main.name)) return false;
  const names = symbols.filter((s) => s.in === main.name && s.kind === "method" && s.name !== main.name && !OF_EVERY_CLASS.test(s.name)).map((s) => s.name);
  if (KEPT.test(path)) return names.every((name) => /^(get|set|is|has|add|remove|Get|Set)(?=[A-Z_])/.test(name));
  const changes = new Set(names.filter((name) => /^set[A-Z]/.test(name)).map((name) => name.slice(3)));
  return changes.size > 0 && names.every((name) => /^(get|set|is)[A-Z]/.test(name)) && names.some((name) => changes.has(name.replace(/^(get|is)/, "")) && !name.startsWith("set"));
}

const JOBS: Job[] = [
  // Laravel and Symfony, in PHP
  { says: "Says which input is allowed", kind: /Request$/, fits: at(/(^|\/)Http\/Requests\//, /Request\.php$/) },
  { says: "Makes sample data to try things out with", kind: /Factory$/, fits: at(/(^|\/)database\/factories\//, /Factory\.php$/) },
  { says: "Puts the first data in the database", kind: /^Database(?=Seeder$)|(Table)?Seeder$/, fits: at(/(^|\/)database\/(seeds|seeders)\//, /Seeder\.php$/), alone: true },
  { says: "Sets up a part of the app when it starts", kind: /^App(?=ServiceProvider$)|ServiceProvider$/, fits: at(/(^|\/)Providers\//, /ServiceProvider\.php$/), alone: true },
  { says: "Says who may do what", kind: /Policy$/, fits: at(/(^|\/)app\/Policies\//, /Policy\.php$/) },
  { says: "A command to run in the terminal", kind: /Command$/, fits: at(/(^|\/)Console\/Commands\//, /\.php$/) },
  { says: "Work that's done in the background", kind: /Job$/, fits: at(/(^|\/)app\/Jobs\//, /\.php$/) },
  { says: "Runs before a request is answered", kind: /Middleware$/, fits: at(/(^|\/)Http\/Middleware\//, /\.php$/) },
  // Ruby on Rails
  { says: "Work that's done in the background", kind: /_job$/, fits: at(/(^|\/)app\/jobs\//, /_job\.rb$/) },
  { says: "Sends emails", kind: /_mailer$/, fits: at(/(^|\/)app\/mailers\//, /_mailer\.rb$/) },
  { says: "Describes what the data looks like", kind: /$^/, fits: at(/(^|\/)app\/models\/(?!concerns\/)/, /\.rb$/), tells: true },
  // Angular. "app.component.ts" holds all other parts.
  { says: "The frame around every page of the app", kind: /^app$/, fits: (file) => /(^|\/)app\.component\.ts$/.test(file.path) && usesAny(/^@angular\/core$/)(file), alone: true },
  { says: "Draws a part of the screen", kind: /$^/, fits: (file) => /\.component\.ts$/.test(file.path) && usesAny(/^@angular\/core$/)(file), tells: true },
  // Any of them
  { says: "Answers requests to the server", kind: /_?[cC]ontroller$/, fits: (file) => at(/(^|\/)controllers?\//i, /[cC]ontroller\.(php|rb)$/)(file) || /Controller\.(java|kt)$/.test(file.path) && (inSpring(file) || inServlets(file)) || at(/(^|\/)Controllers\//, /Controller\.cs$/)(file) && inDotnet(file), tells: true },
  { says: "Answers requests to the server", kind: /Resource$/, fits: (file) => /(^|\/)(rest|resources?)\/([^/]+\/)*\w+Resource\.(java|kt)$/.test(file.path) && inSpring(file), tells: true },
  { says: "Answers requests to the server", kind: /(Api|API|Endpoint|Resource|Rest)$/, fits: (file, main) => !!file.answers && CLASSES(file) && /[a-z](Api|API|Endpoint|Resource|Rest)$/.test(main.name), tells: true },
  { says: "An error that the code can report", kind: /Exception$/, fits: (file, main) => CLASSES(file) && /Exception$/.test(main.name) && !file.symbols?.some((s) => s.name === "main") },
  { says: "Runs before a request is answered", kind: /(Middleware|Filter)$/, fits: (file) => /Middleware\.cs$/.test(file.path) && usesAny(/^Microsoft$/)(file) || /Filter\.(java|kt)$/.test(file.path) && inServlets(file) },
  { says: "Connects the code to the database", kind: /^App(lication)?(?=(Db)?Context$)|(Db)?Context$/, fits: (file) => /Context\.cs$/.test(file.path) && (/DbContext\.cs$/.test(file.path) && usesAny(/^Microsoft$/)(file) || !!file.symbols?.some((s) => s.name === "OnModelCreating")), alone: true },
  { says: "Gets data from the database, and saves it", kind: /(Repository|Repo|DAO|Dao)(Impl)?$|_model$/, fits: (file, main) => CLASSES(file) && !/^(Mock|Fake|Stub|InMemory|Base|Abstract)/.test(main.name) && (main.kind === "class" && /[a-z](Repository|Repo|DAO|Dao)(Impl)?$/.test(main.name) || JVM(file) && /Repository$/.test(main.name) && inSpring(file) || at(/(^|\/)models\//, /_model\.php$/)(file)), tells: true },
  { says: "Describes what the data looks like", kind: /(Dto|DTO|(View)?Model|VM|VO|Entity|Bean|Pojo|POJO)$/, fits: (file, main) => CLASSES(file) && main.kind === "class" && (/(Dto|DTO)$/.test(main.name) || onlyHolds(file, main)) },
  { says: "Describes what the data looks like", kind: /$^/, fits: (file) => at(/(^|\/)app\/Models\//, /\.php$/)(file) && usesAny(/^Illuminate$/)(file), tells: true },
];

/** What a class is for, when its toolkit gives that kind of class a fixed job. `about` is what's left of its name. */
export function jobOf(file: RepoFile, main: CodeSymbol | undefined): { says: string; about: string; tells: boolean } | undefined {
  if (!main || main.kind !== "class" && main.kind !== "type") return undefined;
  const base = nameOfFile(file.path).replace(/(?<=.)\.[^]*$/, "");
  if (SHARED_BY_ALL.test(base)) return undefined;
  const job = JOBS.find(({ kind, fits, alone }) => fits(file, main) && (alone || base.replace(kind, "")));
  return job && { says: job.says, about: base.replace(job.kind, "").replace(job.kind, ""), tells: !!job.tells };
}

const inDjango = usesAny(/^django$/), inNext = usesAny(/(^|[/-])next(js)?([-/]|$)/), inAngular = usesAny(/^@angular\/core$/), inNest = usesAny(/^@nestjs\/common$/), onRouter = usesAny(/^react-router(-dom)?$/);
const has = (names: RegExp) => ({ symbols = [] }: RepoFile) => symbols.some((s) => names.test(s.name));

/**
 * Files that a toolkit puts in every project, or that it finds by their name, so their job is always the same. The part of a path
 * called "about" comes after the sentence: "shop/apps.py" is about the shop.
 */
const FIXED: [where: RegExp, says: string, proves?: (file: RepoFile) => boolean][] = [
  [/(?:^|\/)(?<about>[^/]+)\/apps\.py$/, "Tells Django about this part of the site", inDjango],
  [/(^|\/)settings\/(?:base|common|defaults?|shared)\.py$/, "Settings that the others in this folder start from"],
  [/(^|\/)settings\/(?:dev|development|local)\.py$/, "Settings for working on the project on your own computer"],
  [/(^|\/)settings\/(?:prod|production|live)\.py$/, "Settings for when people really use it"],
  [/(^|\/)settings\/staging\.py$/, "Settings for a last try before people really use it"],
  [/(^|\/)settings\/(?:tests?|testing|ci)\.py$/, "Settings for when the tests run", (file) => !inDjango(file) && !has(/^(test|Test)/)(file)],
  [/(^|\/)app\/Http\/Controllers\/Controller\.php$/, "Holds what all the code that answers requests shares"],
  [/(^|\/)app\/Http\/Kernel\.php$/, "Lists what runs before a request is answered"],
  [/(^|\/)app\/Console\/Kernel\.php$/, "Says which commands run by themselves, and when"],
  [/(^|\/)app\/Exceptions\/Handler\.php$/, "Decides what happens when something goes wrong"],
  [/(^|\/)app\/robots\.[jt]s$/, "Tells search engines which pages they may visit"],
  [/(^|\/)app\/sitemap\.[jt]s$/, "Lists the site's pages for search engines"],
  [/(^|\/)app\/(?:.+\/)?(?:opengraph|twitter)-image\.[jt]sx?$/, "Draws the picture that shows when someone shares a link to the site"],
  [/^(?!(?:.+\/)?(?:lib|utils?|helpers?|supabase|server|auth)\/[^/]+$)(?:.+\/)?(?:middleware|proxy)\.[jt]s$/, "Runs before a page of the site opens", inNext],
  [/(^|\/)instrumentation\.[jt]s$/, "Runs once when the server starts", has(/^register$/)],
  [/(^|\/)app\.module\.ts$/, "Puts the server together", inNest],
  [/(?:^|\/)(?<about>[^/]+)\.module\.ts$/, "Puts together one part of the server", inNest],
  [/(^|\/)app(?:\.server)?\.module\.ts$/, "Puts the app together", inAngular],
  [/(?:^|\/)(?<about>[^/]+)\.module\.ts$/, "Puts together one part of the app", inAngular],
  [/(?:^|\/)(?<about>[^/]+)\.pipe\.ts$/, "Changes how something is shown", inAngular],
  [/(?:^|\/)(?<about>[^/]+)\.directive\.ts$/, "Gives parts of the screen something extra", inAngular],
  [/(?:^|\/)(?<about>[^/]+)\.interceptor\.ts$/, "Sees every request to the server, and its answer", inAngular],
  [/(?:^|\/)(?<about>[^/]+)\.guard\.ts$/, "Says who may open a page", inAngular],
  [/(?:^|\/)(?<about>[^/]+)\.guard\.ts$/, "Says who may ask the server for something", inNest],
  [/(^|\/)AdminRoute\.[jt]sx?$/, "Keeps pages closed for everyone who isn't an admin", onRouter],
  [/(^|\/)(?:(?:Private|Protected|Auth)Route|Require(?:Auth|Login))\.[jt]sx?$/, "Keeps pages closed for people who haven't logged in", onRouter],
  [/(^|\/)(?:catchAsync|async-?[hH]andler|async-?[wW]rapper|wrapAsync|middleware\/async)\.[jt]s$/, "Passes on what goes wrong while a request is answered, so that one place can deal with it"],
  [/(^|\/)passport\.[jt]s$/, "Says how people log in, with Passport", usesAny(/^passport(-.+)?$/)],
  [/(^|\/)\.storybook\/main\.[cm]?[jt]sx?$/, "Settings for Storybook, which shows the parts of the screen one by one"],
  [/(^|\/)\.storybook\/preview\.[cm]?[jt]sx?$/, "Says how Storybook shows the parts of the screen"],
  [/(^|\/)\.storybook\/manager\.[cm]?[jt]sx?$/, "Says what Storybook itself looks like"],
  [/(^|\/)GlobalUsings\.cs$/, "Names the packages that every file around it can use"],
  [/(^|\/)Global\.asax\.(?:cs|vb)$/, "Runs when the site starts"],
  [/(^|\/)Startup\.cs$/, "Puts the server together when it starts", (file) => usesAny(/^(Microsoft|Owin)$/)(file) && has(/^(Configur(e|eServices|ation)|Startup)$/)(file)],
  [/(^|\/)App_Start\/(?:Route|WebApi)Config\.(?:cs|vb)$/, "Says which address leads to which code"],
  [/(^|\/)App_Start\/BundleConfig\.(?:cs|vb)$/, "Puts scripts and styles together, so that pages open faster"],
  [/(^|\/)App_Start\/FilterConfig\.(?:cs|vb)$/, "Says what runs before and after every request"],
  [/(?:^|\/)(?<about>[^/]+)\/package-info\.java$/, "Tells Java about the folder that it's in"],
  [/(^|\/)Constants\.(?:cs|java|kt|vb)$/, "Holds fixed values that other code uses", ({ symbols = [] }) => !symbols.some((s) => s.kind === "function" || s.kind === "method" && s.name !== "Constants")],
  [/(^|\/)ios\/(?:.+\/)?AppDelegate\.(?:swift|mm?)$/, "Runs when the iPhone app opens"],
  [/(^|\/)macos\/(?:.+\/)?AppDelegate\.swift$/, "Runs when the Mac app opens"],
  [/(^|\/)macos\/(?:.+\/)?MainFlutterWindow\.swift$/, "The window of the app on a Mac"],
  [/(^|\/)MainActivity\.(?:kt|java)$/, "Opens the app on Android", usesAny(/^(io\.flutter|com\.facebook)$/)],
  [/(^|\/)MainApplication\.(?:kt|java)$/, "Gets the app ready on Android, before it opens", usesAny(/^com\.facebook$/)],
  [/(^|\/)_?gitignore$/, "Becomes the .gitignore of a new project: the files that git skips"],
  [/(^|\/)[._]?version(?:\.txt)?$/i, "Says which version this is"],
];

/** What a file is for when its toolkit gives that name a fixed job. `about` is a part of its path. */
export function fixedJobOf(file: RepoFile): { says: string; about: string } | undefined {
  const job = FIXED.find(([where, , proves]) => where.test(file.path) && (!proves || proves(file)));
  return job && { says: job[1], about: job[0].exec(file.path)?.groups?.about ?? "" };
}

/** What Django's own files hold. Their names are the same in every part of a site. */
export function jobInDjango({ path, external }: RepoFile, contents: string): string | undefined {
  const isApi = external.includes("rest_framework"), file = nameOfFile(path);
  if (!isApi && !external.includes("django")) return undefined;
  if (file === "admin.py") return "Says what the site's admin pages show.";
  if (!contents) return undefined;
  if (file === "views.py") return `${isApi ? "Answers requests to the server" : "Answers when someone opens a page or sends a form"}: ${contents}.`;
  if (file === "forms.py") return `Describes the forms that people fill in: ${contents}.`;
  if (file === "serializers.py") return `Turns data into something that the server can send: ${contents}.`;
  return undefined;
}
