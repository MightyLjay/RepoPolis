// Answers "How do I run it?": the document that gives the steps, what the project needs first, and the file that starts it.
import { besideTheCode, isUnread } from "./files.ts";
import { isSecretFile } from "./secrets.ts";
import { plainly, whatItIsCalled, whereItStarts } from "./starting.ts";
import type { RepoFile, RepoMap } from "./types.ts";
import { isReadme, nameOfFile } from "./words.ts";

/** `says`: a document with the steps. `needs`: what has to be there first. `opens`: where the program starts. */
export interface Step { file: RepoFile; why: string; is: "says" | "needs" | "opens" }

const PERSON = "(?:i|we|you|one|someone|somebody|people|an? (?:\\w+ )?(?:person|developer|student|beginner|newcomer))";
const DO = "(?:run|start|launch|boot|execute|install|set up|setup|build|compile|serve|host|try|try out|open)";
/** "How do I run?" is a whole question. "How do I start?" asks where to begin with the code. */
const ALONE = "(?:run|install|set up|setup|build|compile|launch)";
const PLACE = "(?: (?:locally|myself|yourself|first|now|here|at home|from scratch|for the first time|for development|in development|in docker|with docker|(?:on|in|with|from|using) (?:my|your|our|a|an|the)? ?(?:own |new |local )?(?:computer|machine|laptop|pc|mac|phone|system|localhost|terminal|command line|browser|windows|linux|vs ?code|visual studio|visual studio code|android studio|xcode|xampp)|after (?:cloning|downloading)(?: (?:it|this|the (?:repo|repository|project|code)))?)){0,2}";

/** "How do I run it?", "What do I need to install?" and "Which command starts the app?". "How do I run the tests?" is about the tests. */
export function asksToRun(map: RepoMap, question: string): boolean {
  const said = plainly(question), it = whatItIsCalled(map);
  return [
    `how (?:do|can|could|should|would|must|did) ${PERSON} ${DO} ${it}${PLACE}`,
    `how (?:do|can|could|should|would|must) ${PERSON} ${ALONE}${PLACE}`,
    `(?:how (?:do|can|could|should|would) ${PERSON}|how to) set ${it} up${PLACE}`,
    `how to (?:${DO} ${it}|${ALONE})${PLACE}`,
    `(?:how (?:do|can|could|should) ${PERSON}|how to) get ${it} (?:to (?:run|work|start)|running|working|started|up and running|up)${PLACE}`,
    `(?:how (?:do|can|could|should) ${PERSON}|how to) get started(?: with ${it})?`,
    `how (?:is|was) ${it} (?:run|started|installed|launched|set up)${PLACE}`,
    `(?:can|could) ${PERSON} ${DO} ${it}${PLACE}`,
    `what (?:do|does|should|must) ${PERSON} (?:need|have|install|download)(?: to (?:run|start|install|have|do|set up|download|know|build|try))?(?: first| ${it})?(?: (?:to|before|for) (?:${DO}|(?:running|starting|using|installing|building)) ${it})?${PLACE}`,
    `what does ${it} need(?: to (?:run|start|work))?`,
    `(?:what|which) commands? (?:do|should|must|can) ${PERSON} (?:run|use|need|type)(?: (?:first|to ${DO} ${it}))?${PLACE}`,
    `(?:what|which) commands? (?:starts?|runs?|launch(?:es)?|builds?|installs?) ${it}`,
  ].some((pattern) => new RegExp(`^(?:so |and |then |ok |okay )?${pattern}$`, "u").test(said));
}

const TO_INSTALL = "It lists the outside packages that have to be installed first.", TO_BUILD = "It says how to build the project, and which outside packages that takes.";
/** What lists the outside packages, for each language. The first one in a folder says most. */
const PACKAGES: { of: RegExp; files: RegExp[]; why: string }[] = [
  { of: /^(javascript|typescript|vue|svelte|astro)$/, files: [/^package\.json$/, /^deno\.jsonc?$/], why: "It lists the outside packages to install first, and the project's own commands." },
  { of: /^python$/, files: [/^requirements\.txt$/, /^pyproject\.toml$/, /^environment\.ya?ml$/, /^pipfile$/, /^setup\.py$/, /^requirements[\w.-]*\.txt$/], why: TO_INSTALL },
  { of: /^php$/, files: [/^composer\.json$/], why: TO_INSTALL },
  { of: /^(java|kotlin|scala|groovy)$/, files: [/^pom\.xml$/, /^build\.gradle(\.kts)?$/, /^build\.xml$/], why: TO_BUILD },
  { of: /^(csharp|vb|fsharp)$/, files: [/\.slnx?$/, /\.(cs|vb|fs)proj$/], why: "Visual Studio opens the whole project with this file." },
  { of: /^dart$/, files: [/^pubspec\.yaml$/], why: TO_INSTALL },
  { of: /^ruby$/, files: [/^gemfile$/], why: TO_INSTALL },
  { of: /^go$/, files: [/^go\.mod$/], why: TO_INSTALL },
  { of: /^rust$/, files: [/^cargo\.toml$/], why: TO_BUILD },
  { of: /^elixir$/, files: [/^mix\.exs$/], why: TO_BUILD },
  { of: /^swift$/, files: [/^package\.swift$/, /^podfile$/], why: TO_BUILD },
  { of: /^(c|cpp)$/, files: [/^cmakelists\.txt$/], why: TO_BUILD },
];
/** Flutter and React Native put a project for each kind of phone or computer inside the app. Their own tools build those. */
const PLATFORM = /(^|\/)(android|ios|macos|linux|windows)\//;
const SIDES = /^(client|server|front-?end|back-?end|web|api|app|ui)$/i;
const DOCUMENT = /^(install(ation|ing)?|set[-_ ]?up|getting[-_ ]?started|quick[-_ ]?start|how[-_ ]?to[-_ ]?(run|install)|run(ning)?|develop(ment|ing)|local[-_ ]?(setup|development))([-_ ]?(guide|instructions|steps|locally))?\.(md|markdown|rst|txt|adoc)$|^install$/i; // a file called "setup" is a script
const TO_FILL_IN = /^\.?env[._-]?(example|sample|template|dist)$|^\.env\.\w+\.(example|sample|template)$|^example\.env$|(env|config|settings|secrets?|credentials)[._-](example|sample|template)\.\w+$/i;
const COMPOSE = /^(docker-)?compose\.ya?ml$/i, DOCKERFILE = /^(docker|container)file$/i;
const SCRIPT = /^(run|start|launch|install|setup|bootstrap|dev|serve|init)([-_]?(app|all|dev|server|local|project|windows|linux|mac))?\.(sh|bat|cmd|ps1|command|pyw)$|^((gnu)?makefile|justfile|taskfile\.ya?ml)$/i;

const SHOWN = 6;
const level = (f: RepoFile) => f.path.split("/").length;
const folderOf = (f: RepoFile) => f.path.slice(0, f.path.lastIndexOf("/") + 1);

/** What someone needs to run the project, in the order in which they need it. Empty when nothing here tells. */
export function howToRun(map: RepoMap, sideOf?: (file: RepoFile) => "server" | "browser" | undefined, isTogether?: (one: RepoFile, other: RepoFile) => boolean): Step[] {
  const beside = besideTheCode(map);
  const files = map.files.filter((f) => f.bytes > 0 && !f.made && !f.library && !isUnread(f) && !isSecretFile(f.path)).sort((a, b) => level(a) - level(b) || a.path.length - b.path.length);
  const own = files.filter((f) => !beside(f.path));
  const named = (pattern: RegExp, deepest: number) => own.filter((f) => level(f) <= deepest && !f.path.startsWith(".dev") && pattern.test(nameOfFile(f.path)));
  const opens = whereItStarts(map, { kind: "first" }, SHOWN, sideOf, isTogether).filter((s) => s.isFirst && !s.isGuess && !/examples|other code/.test(s.why)); // nobody runs a library

  // The readme at the top is about all of it. Without one, "client" and "server" can each have their own, and a readme in
  // any other folder is only about that folder, unless the program starts there.
  const readmes = files.filter((f) => isReadme(f) && f.setsUp), aboutAll = readmes.filter((f) => level(f) === 1 || /^(docs|\.github)\/[^/]+$/i.test(f.path));
  const says = aboutAll.length ? aboutAll.slice(0, 1) : readmes.filter((f) => !beside(f.path) && (SIDES.test(folderOf(f).slice(0, -1)) || opens.some((s) => s.file.path.startsWith(folderOf(f))))).slice(0, 2);
  const documents = files.filter((f) => DOCUMENT.test(nameOfFile(f.path)) && (level(f) === 1 || /^(docs?|documentation)\/[^/]+$/i.test(f.path)) && f.language !== "python");

  const count = new Map<string, number>();
  for (const f of own) count.set(f.language, (count.get(f.language) ?? 0) + 1);
  const written = (of: RegExp) => [...count].reduce((sum, [language, n]) => sum + (of.test(language) ? n : 0), 0);
  const kinds = PACKAGES.map((kind) => ({ ...kind, in: written(kind.of) })).sort((a, b) => b.in - a.in);
  const inFolder = (folder: string): Step[] => {
    const here = own.filter((f) => folderOf(f) === folder);
    const all = kinds.flatMap(({ files, why, in: n }) => {
      const file = files.map((pattern) => here.find((f) => pattern.test(nameOfFile(f.path).toLowerCase()))).find(Boolean);
      return file ? [{ file, why, is: "needs" as const, n }] : [];
    });
    // Prettier's "package.json" in a project in Rust has nothing to do with running it.
    return all.filter((one) => one.n > 0 || all.every((other) => !other.n));
  };
  const folders = [...new Set(own.filter((f) => level(f) <= 3 && !PLATFORM.test(f.path)).map(folderOf))];
  const atTop = inFolder(""), perSide = folders.filter((folder) => folder && SIDES.test(folder.split("/").at(-2)!)).flatMap(inFolder);
  const packages = [...atTop, ...(perSide.length <= 2 || !atTop.length ? perSide : [])];
  if (!packages.length) packages.push(...(folders.map(inFolder).find((some) => some.length) ?? []));

  const toFillIn = named(TO_FILL_IN, 3);
  const tables = own.filter((f) => f.language === "sql" && level(f) <= 3 && !/migrat|seed|quer(y|ies)/i.test(f.path)).sort((a, b) => b.bytes - a.bytes);
  const docker = [...named(COMPOSE, 2), ...named(DOCKERFILE, 1)];
  const scripts = [...named(SCRIPT, 1), ...files.filter((f) => /^(scripts|bin)\/[^/]+$/.test(f.path) && SCRIPT.test(nameOfFile(f.path)))];

  const as = (is: Step["is"], why: string) => (file: RepoFile): Step => ({ file, why, is });
  const groups: Step[][] = [
    says.map(as("says", "It has the steps to install or run the project.")),
    documents.slice(0, 1).map(as("says", "Judging by its name, it says how to set the project up.")),
    packages,
    toFillIn.map(as("needs", "Copy it, and fill in your own settings.")),
    (tables.length <= 3 ? tables.slice(0, 1) : []).map(as("needs", "The database has to be there first.")),
    docker.slice(0, 1).map(as("needs", "With Docker, you can also start it from here.")),
    scripts.slice(0, 1).map((file) => as("needs", /file(\.ya?ml)?$/i.test(file.path) ? "It has short names for long commands, such as building and testing." : "Judging by its name, this script does a part of the work.")(file)),
    opens.map(({ file, why }) => ({ file, why, is: "opens" })),
  ];
  // First one of every kind, and then a second one where there's room.
  const chosen = new Set<Step>();
  for (let i = 0; i < SHOWN; i++) for (const group of groups) if (group[i] && chosen.size < SHOWN) chosen.add(group[i]);
  const last = groups.at(-1)![0];
  if (last && chosen.size && !chosen.has(last)) { chosen.delete([...chosen].at(-1)!); chosen.add(last); }
  const seen = new Set<string>();
  return groups.flat().filter((step) => chosen.has(step) && !seen.has(step.file.path) && seen.add(step.file.path));
}
