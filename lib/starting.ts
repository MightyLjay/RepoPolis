// Answers "Where does the app start?": the file that opens first, and what comes after it.
import { besideTheCode, isUnread } from "./files.ts";
import { doorOf, type FrontDoor, frontDoor, isCode, isStyle } from "./front-door.ts";
import type { RepoFile, RepoMap } from "./types.ts";
import { isReadme, nameOfFile } from "./words.ts";

type Side = "server" | "browser";
/** `isFirst`: nothing of the project runs before this one. */
export interface Start { file: RepoFile; why: string; isFirst: boolean; isGuess?: boolean; side?: Side }

/** What people call a project when they ask about the whole of it. */
const WHOLE = "app|application|program|project|code|codebase|repo|repository|software|system|tool|execution";
const SERVER = "server|back[- ]?end|api", BROWSER = "client|front[- ]?end|website|site";
const DETERMINERS = "(?:(?:the|this|your|its|whole|entire) ){0,2}";
const WHEN = "(?: (?:when|after|once|if) .{1,80})?";

/** `first`: where the program starts. `reading`: where a person should. */
export type Asked = { kind: "first"; side?: Side } | { kind: "reading" };

/** A question in small letters, without its marks. */
export const plainly = (question: string) => question.slice(0, 300).toLowerCase().replace(/[’‘]/g, "'").replace(/\bwhat's\b/g, "what is").replace(/\bwhere's\b/g, "where is").replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim();
/** Everything that a question can call the whole project, or its server or its website. The name of the project itself is one of them. */
export function whatItIsCalled(map: RepoMap): string {
  const own = map.repo.name.toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, " ").trim();
  return `(?:it|this|everything|${DETERMINERS}(?:${WHOLE}|(${SERVER})|(${BROWSER})${own ? `|${own}` : ""})(?: (?:app|code|itself))?)`;
}

/**
 * "Where does the app start?", "What's the entry point?" and "Which file runs first?" all ask for the same place, and "Where
 * should I start?" asks for a first tour. "Where does a booking start?" is about bookings, so that's no question for here.
 */
export function asksForStart(map: RepoMap, question: string): Asked | undefined {
  const said = plainly(question), it = whatItIsCalled(map);
  const is = (pattern: string) => new RegExp(`^(?:so |and |then )?${pattern}$`, "u").exec(said);
  if (is("(?:where|how) (?:should|do|can|could|would|must|shall) (?:i|we|you|someone|somebody|one|an? (?:\\w+ )?(?:person|developer|student|beginner|newcomer)) (?:start|begin)(?: (?:reading|looking|learning|exploring|first))*(?: (?:with|in|on|at))?(?: (?:it|this|(?:the|this) (?:code|project|repo|repository|codebase)))?")
    || is("(?:what|which files?|which parts?) (?:should|do|can|must) (?:i|we|you) (?:read|look at|open|see) first")) return { kind: "reading" };
  const found = is(`(?:where|how|when|in (?:which|what) (?:file|place)|(?:which|what) (?:file|place)) (?:does|do|did|will|is|would) ${it} (?:code |file )?(?:start|starts|begin|begins|launch|boot|started|launched|booted|opened)(?: (?:up|first|running|executing|from))?${WHEN}`)
    ?? is(`(?:what|where|which) (?:file )?(?:is|are) (?:the |its |this )?(?:main |first )?(?:entry ?-?points?|starting points?|start(?:ing)? files?|main files?|entry files?|first files?)(?: (?:of|for|in|to) ${it})?`)
    ?? is(`(?:what|which) (?:(?:file|code|script|function|class) )?(?:is |gets )?(?:runs?|executes?|executed|opens?|opened|loads?|loaded|starts?|called) first(?: in ${it})?${WHEN}`)
    ?? is(`(?:what|which) (?:file|code|script) (?:starts|launches|boots|opens|runs) ${it}`)
    ?? is(`how does ${it} run`);
  return found ? { kind: "first", ...(found[1] ? { side: "server" as const } : found[2] ? { side: "browser" as const } : {}) } : undefined;
}

type Door = FrontDoor & { side?: Side };
type Roads = Map<string, string[]>;
function roadsOf(map: RepoMap): Roads {
  const leads: Roads = new Map();
  for (const e of map.edges) {
    if (e.asks || e.from === e.to) continue; // the page doesn't start the server
    const all = leads.get(e.from);
    if (all) all.push(e.to);
    else leads.set(e.from, [e.to]);
  }
  return leads;
}

function opens(leads: Roads, from: RepoFile, to: RepoFile): boolean {
  const seen = new Set([from.path]);
  for (const path of seen) leads.get(path)?.forEach((next) => seen.add(next)); // a Set also walks through what's added on the way
  return from !== to && seen.has(to.path);
}

/** "server/app.py" opens the server. "settings/index.ts" only opens its own folder, and "js/layout.js" nothing at all. */
function opensAPart(path: string): boolean {
  const folder = path.split("/").at(-2) ?? "", isIndex = /^(index|layout|page)\.(?!html)/i.test(nameOfFile(path));
  if (/^manage\.py$|^Program\.cs$|Application\.(java|kt)$/.test(nameOfFile(path)) || (!isIndex && path.split("/").length < 3)) return true;
  return /^((src|app|source|public|www|web|site|client|front-?end|server|back-?end|api|functions|routes)|)$/i.test(folder);
}

/** Create React App puts these in every project, and nothing of the app happens there. */
const IN_EVERY_APP = /(^|\/)(reportWebVitals|(register)?[sS]erviceWorker(Registration)?|setupTests)\.\w+$/;
const WHOLE_SCREEN = /^app\.\w+$/i;

/** What opens next, step by step along the roads. Of the files at one step, "App.jsx" comes first, and then those that lead to the most others. */
function comesNext(map: RepoMap, leads: Roads, first: RepoFile, most: number, taken: Set<string>): Start[] {
  const byPath = new Map(map.files.map((f) => [f.path, f])), beside = besideTheCode(map);
  const isOne = (f: RepoFile) => isCode(f) && !isStyle(f) && !isUnread(f) && !beside(f.path) && !f.made && !f.library && !IN_EVERY_APP.test(f.path);
  const further = (f: RepoFile) => leads.get(f.path)?.length ?? 0, found: Start[] = [];
  for (let step = [first]; step.length && found.length < most;) {
    const next: Start[] = [];
    for (const from of step) {
      for (const path of leads.get(from.path) ?? []) {
        const file = byPath.get(path);
        if (!file || taken.has(path) || !isOne(file)) continue;
        taken.add(path);
        next.push({ file, why: `${nameOfFile(from.path)} leads here.`, isFirst: false });
      }
    }
    found.push(...next.sort((a, b) => Number(WHOLE_SCREEN.test(nameOfFile(b.file.path))) - Number(WHOLE_SCREEN.test(nameOfFile(a.file.path))) || further(b.file) - further(a.file)));
    step = next.map(({ file }) => file);
  }
  return found.slice(0, most);
}

/**
 * The files for an answer, in the order in which they open. An app with a server starts in two places: the page opens in the
 * browser, and the server waits for it. Empty when no file is a place to start, as in a book.
 */
export function whereItStarts(map: RepoMap, asked: Asked, most: number, sideOf?: (file: RepoFile) => Side | undefined, isTogether: (one: RepoFile, other: RepoFile) => boolean = () => true): Start[] {
  const door = doorOf(map);
  if (!door) return [];
  const of = (side: Side): FrontDoor | undefined => {
    if (sideOf?.(door.file) === side) return door;
    const own = frontDoor(map, (file) => sideOf?.(file) === side);
    return own && !own.isGuess && sideOf?.(own.file) === side && opensAPart(own.file.path) && isTogether(door.file, own.file) ? own : undefined;
  };
  const leads = roadsOf(map), sides = sideOf ? (["browser", "server"] as const).flatMap((side) => { const at = of(side); return at ? [{ ...at, side }] : []; }) : [];
  const side = asked.kind === "first" ? asked.side : undefined, only = side && sides.find((d) => d.side === side);
  if (side && sideOf && !only) return [];
  // "main.py" at the top can be a program of its own, beside the website in "web". When one opens the other, they start together.
  const others = sides.filter((d) => d.file !== door.file && !opens(leads, door.file, d.file)), own = sides.find((d) => d.file === door.file);
  const isFirst = own || !others.some((d) => opens(leads, d.file, door.file));
  const all: Door[] = own ? [own, ...others].sort((a, b) => sides.indexOf(a) - sides.indexOf(b)) : [...(isFirst ? [door] : []), ...others];
  const doors: Door[] = only ? [only] : door.isGuess ? [door] : all;
  const taken = new Set(doors.map(({ file }) => file.path)), share = Math.floor(most / doors.length);
  const readme = asked.kind === "reading" ? map.files.find((f) => isReadme(f) && !f.path.includes("/") && !f.starter) : undefined;
  return [
    ...(readme ? [{ file: readme, why: `It says what the project is for${readme.setsUp ? " and how to run it" : ""}.`, isFirst: false }] : []),
    ...doors.flatMap(({ file, why, isGuess, side }) => [{ file, why: side && doors.length > 1 ? why.replace("the project starts here", side === "server" ? "the server starts here" : "the part in the browser starts here") : why, isFirst: true, isGuess, ...(doors.length > 1 ? { side } : {}) }, ...comesNext(map, leads, file, share - 1, taken)]),
  ].slice(0, most);
}
