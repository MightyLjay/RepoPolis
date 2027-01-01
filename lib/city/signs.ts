// The signs above the city, and plain names for folders to put on them.
import type { CityPlan } from "./layout.ts";
import { asOneWord, writtenAs } from "../words.ts";

/** A sign floating over a place in the city. Drawn as normal HTML, so text stays sharp at any zoom. */
export interface Sign {
  key: string;
  x: number;
  y: number;
  z: number;
  text: string;
  /** Smaller second line, such as the real folder name. */
  detail?: string;
  /** For a stop of a tour: its number, which is all the sign says when there's no room for the name. */
  short?: string;
  kind: "district" | "building" | "stop" | "floor";
  /** Signs with a higher number win when two overlap. */
  priority: number;
  /** For a floor: the size of its building. The tag hangs beside it instead of floating above. */
  beside?: { w: number; d: number; color: string };
  /** For a stop or an open file: the size of its building. No folder's sign hangs in front of that. */
  on?: { w: number; d: number; h: number };
}

/** How far above the roof the sign of a building starts. */
export const SIGN_ABOVE_ROOF = 1;

/** What the sign of a tour's stop says, counting from 0. */
export const stopSign = (index: number, title: string) => `${index + 1}. ${title}`;

/** Half the width of a stop's sign in pixels, estimated from its text: the camera sets off before the sign is there. */
export const halfWidthOf = (sign: string) => sign.length * 3.4 + 11;

/** The part of the screen a sign takes up, in pixels. */
export interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}

export const touches = (a: Box, b: Box) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

/** How high a sign with one line stands above its point, in pixels. */
export const SIGN_HEIGHT = 38;

/** A stop's sign on the screen. `x` and `y` are the point on the roof that it stands on. */
export interface StopOnScreen {
  x: number;
  y: number;
  text: string;
  short: string;
}

/** `up` is how much higher than usual the sign stands, on a longer post, because another sign is in its place. Below 0 it hangs lower. */
type PlacedStop = { box: Box; whole: boolean; up: number } | null;

/** How far from its usual place a sign may look for a gap between the others, in pixels: two rows. */
const FARTHEST = 2 * SIGN_HEIGHT;

/** How much of a roof stays in sight under the signs of other stops, in pixels. */
const ROOF = 16;

/** How far the post of a sign stays from the sign's corners, in pixels. */
export const POST_FROM_CORNER = 8;

/**
 * Gives every stop of a tour a place for its number first, and then its whole name where that still fits. A sign near
 * the side of the screen moves inwards, and one at the top hangs lower, in front of its own roof, so none is cut off.
 * When another sign is in the way, the number moves aside as far as its post allows, or else it stands above the other
 * one. With no room above, it hangs lower, in front of its own building. Without any room it gets no sign (null).
 */
export function placeStops(stops: StopOnScreen[], from: number, to: number, taken: Box[] = [], bottom = Infinity): PlacedStop[] {
  const boxOf = ({ x, y }: StopOnScreen, text: string, up = 0, aside = 0): Box => {
    const half = Math.min(halfWidthOf(text) + 3, (to - from) * 0.35); // a longer name ends in dots
    const middle = Math.max(from + half, Math.min(to - half, x + aside));
    return { l: middle - half, r: middle + half, t: y - up - SIGN_HEIGHT, b: y - up };
  };
  const placed: PlacedStop[] = [];
  const roofs = stops.map(({ x, y }): Box => ({ l: x - ROOF / 2, r: x + ROOF / 2, t: y, b: y + ROOF }));
  const usual = ({ y }: StopOnScreen) => Math.min(0, y - SIGN_HEIGHT);
  /** What a sign at this height would cover. One that hangs lower keeps off the roofs of the other stops, or it would seem to be theirs. */
  const inTheWay = (box: Box, self: number, up: number) => {
    const covered = up < usual(stops[self]) ? roofs.filter((_, i) => i !== self) : [];
    return [...taken, ...placed.flatMap((o, i) => (o && i !== self ? o.box : [])), ...covered].filter((o) => touches(box, o));
  };
  /** A place for the number at this height: right above its roof, or aside. A lower one has no post, so it can stand right beside its roof. */
  const atHeight = (stop: StopOnScreen, i: number, up: number): PlacedStop => {
    const box = boxOf(stop, stop.short, up), others = inTheWay(box, i, up);
    if (!others.length) return { box, whole: false, up };
    const half = (box.r - box.l) / 2, most = up < usual(stop) ? half + 1 : half - POST_FROM_CORNER;
    const asides = others.flatMap((o) => [o.l - half - stop.x - 0.5, o.r + half - stop.x + 0.5]).filter((aside) => Math.abs(aside) <= most).sort((a, b) => Math.abs(a) - Math.abs(b));
    for (const aside of asides) {
      const moved = boxOf(stop, stop.short, up, aside);
      if (!inTheWay(moved, i, up).length) return { box: moved, whole: false, up };
    }
    return null;
  };
  const numberOf = (stop: StopOnScreen, i: number): PlacedStop => {
    // Every row higher is just above what was in the way in the row below.
    for (let up = usual(stop), row = 0; row < 4 && (!row || stop.y - up - SIGN_HEIGHT >= 0); row++) {
      const place = atHeight(stop, i, up);
      if (place) return place;
      up = stop.y - Math.min(...inTheWay(boxOf(stop, stop.short, up), i, up).map((o) => o.t));
    }
    // Then right above or below any of the other signs and roofs, as near to its own roof as it can.
    const heights = [...taken, ...placed.flatMap((o) => o?.box ?? []), ...roofs.filter((_, k) => k !== i)].flatMap((o) => [stop.y - o.t, stop.y - SIGN_HEIGHT - o.b]);
    const onScreen = heights.filter((up) => Math.abs(up) <= FARTHEST && stop.y - up - SIGN_HEIGHT >= 0 && stop.y - up <= bottom);
    for (const up of onScreen.sort((a, b) => Math.abs(a) - Math.abs(b))) {
      const place = atHeight(stop, i, up);
      if (place) return place;
    }
    return null;
  };
  stops.forEach((stop, i) => placed.push(numberOf(stop, i)));
  stops.forEach((stop, i) => {
    const up = placed[i]?.up ?? 0, box = boxOf(stop, stop.text, up);
    if (placed[i] && !inTheWay(box, i, up).length) placed[i] = { box, whole: true, up };
  });
  return placed;
}

/** The point above a folder's buildings that its sign stands on. */
export const signPoint = ({ rect, mass }: CityPlan["districts"][number]) => ({ x: rect.x + rect.w / 2, y: mass + 2.2, z: rect.z + rect.d / 2 });

/**
 * The project's own code gets its signs first, and then the rest, each from big to small. A library can have more tests
 * and documents than code, and then its first view named everything except the code.
 */
function priorityOf({ district, rect, buildings, beside }: CityPlan["districts"][number], plan: CityPlan): number {
  const size = buildings.length + rect.w * rect.d * 0.05;
  const code = beside || district.path.startsWith(".") ? 0 : buildings.filter((i) => plan.buildings[i].file.parsedBy !== "none" && !plan.buildings[i].file.made).length / buildings.length;
  // Only as big as its share of code: the top folder often has one small "index.js" between twenty settings.
  const counts = code ? size * code : size;
  return (code ? 1000 : 0) + (1000 * counts) / (counts + 500);
}

export function districtSigns(plan: CityPlan, labels: Record<string, string>): Sign[] {
  return plan.districts.map((plot) => {
    const { district } = plot;
    const text = labels[district.path] || district.label || plainFolderName(district.path);
    return {
      key: `d:${district.path}`,
      ...signPoint(plot),
      text,
      detail: district.path === "(root)" ? "top folder" : shortPath(district.path),
      kind: "district",
      priority: priorityOf(plot, plan),
    };
  });
}

// Plain names for folders, used until the AI has named them (or when there's no AI).
const PLAIN: Record<string, string> = {
  src: "Main code", source: "Main code", lib: "Shared code", libs: "Shared code", pkg: "Packages", packages: "Packages", internal: "Internal code", cmd: "Commands", bin: "Commands",
  app: "App pages", apps: "Apps", pages: "Pages", components: "Interface parts", ui: "Interface parts", views: "Screens", screens: "Screens", layouts: "Page layouts", _layouts: "Page layouts", _includes: "Parts of pages", _partials: "Parts of pages", partials: "Parts of pages", templates: "Page templates",
  api: "API", ai: "AI", sdk: "SDK", cli: "Command line", routes: "Routes", controllers: "Request handlers", handlers: "Request handlers", middleware: "Middleware", server: "Server", client: "Client", services: "Services", models: "Data models", schemas: "Data shapes", types: "Data shapes",
  utils: "Helpers", util: "Helpers", helpers: "Helpers", hooks: "Hooks", common: "Shared code", shared: "Shared code", core: "Core", config: "Settings", configs: "Settings", "my project": "Settings", db: "Database", database: "Database", prisma: "Database", migrations: "Database changes", supabase: "Database",
  test: "Tests", tests: "Tests", __tests__: "Tests", spec: "Tests", e2e: "Full app tests", "test-d": "Type tests", testdata: "Test data", fixtures: "Test data", benchmarks: "Speed tests", benchmark: "Speed tests", fuzzing: "Random input tests",
  docs: "Documentation", doc: "Documentation", examples: "Examples", example: "Examples", samples: "Examples", demo: "Demo", content: "Written content", blog: "Blog",
  www: "Website", htdocs: "Website", public_html: "Website", wwwroot: "Public files", public: "Public files", static: "Public files", assets: "Images and media", images: "Images", img: "Images", media: "Media", fonts: "Fonts", styles: "Styles", css: "Styles", scss: "Styles", _sass: "Styles", sass: "Styles", js: "Page scripts",
  scripts: "Helper scripts", tools: "Tools", vendor: "Outside libraries", bower_components: "Outside libraries", dist: "Built files", build: "Built files", out: "Built files", ci: "Automation", ".github": "GitHub automation", ".husky": "Commit checks", i18n: "Translations", locales: "Translations", translations: "Translations", plugins: "Plugins", extensions: "Extensions",
};

/** "src/flask/json" → "Json", "tests" → "Tests", ".github/workflows" → "Workflows" */
export function plainFolderName(path: string): string {
  if (path === "(root)") return "Town hall"; // the readme, the licence and the settings live here
  // In a game made with Unity, "Assets" holds the whole game and its "Scripts" are the code.
  if (/(^|\/)Assets\/(.+\/)?_?Scripts$/.test(path)) return "Game code";
  const parts = path.split("/");
  const last = parts[parts.length - 1];
  if (last === "Assets") return last;
  const known = Object.hasOwn(PLAIN, last.toLowerCase()) && PLAIN[last.toLowerCase()]; // a folder can be called "constructor"
  if (known) {
    // "packages/ui/src" would be one of many "Main code" signs, so say which one it is.
    const parent = parts[parts.length - 2];
    return parent && !Object.hasOwn(PLAIN, parent.toLowerCase()) ? `${tidy(parent)}: ${known === known.toUpperCase() ? known : known.toLowerCase()}` : known;
  }
  return tidy(last);
}

/** "compiler/packages/plugin/src/fixtures" → "compiler/…/src/fixtures", and a long name → "…and-Grouping.ipynb" */
export function shortPath(path: string, longest = 34): string {
  if (path.length <= longest) return path;
  const parts = path.split("/");
  const end = parts.slice(-2).join("/");
  const short = parts.length > 3 ? `${parts[0]}/…/${end}` : end;
  if (short.length <= longest) return short;
  // The end tells more than the start, but half a word looks like a mistake. So go on to where the next word begins.
  const rest = short.slice(1 - longest), next = rest.search(/(?<=[/_.\s-])[^/_.\s-]|(?<=[a-z0-9])[A-Z]/);
  return `…${next > 0 && next < rest.length / 2 ? rest.slice(next) : rest}`;
}

function tidy(name: string): string {
  const words = name.replace(/^[._]+/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_.]+/g, " ").trim() || name;
  const title = asOneWord(words);
  return writtenAs(title.split(" ")[0]) === title.split(" ")[0] ? title : title.charAt(0).toUpperCase() + title.slice(1);
}
