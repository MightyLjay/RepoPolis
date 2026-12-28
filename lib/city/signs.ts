// The signs above the city, and plain names for folders to put on them.
import type { CityPlan } from "./layout.ts";

/** A sign floating over a place in the city. Drawn as normal HTML, so text stays sharp at any zoom. */
export interface Sign {
  key: string;
  x: number;
  y: number;
  z: number;
  text: string;
  /** Smaller second line, such as the real folder name. */
  detail?: string;
  kind: "district" | "building" | "stop" | "floor";
  /** Signs with a higher number win when two overlap. */
  priority: number;
  /** For a floor: the size of its building. The tag hangs beside it instead of floating above. */
  beside?: { w: number; d: number; color: string };
}

/** How far above the roof the sign of a building starts. */
export const SIGN_ABOVE_ROOF = 1;

/** What the sign of a tour's stop says, counting from 0. */
export const stopSign = (index: number, title: string) => `${index + 1}. ${title}`;

/** Half the width of a stop's sign in pixels, estimated from its text: the camera sets off before the sign is there. */
export const halfWidthOf = (sign: string) => sign.length * 3.4 + 11;

export function districtSigns(plan: CityPlan, labels: Record<string, string>): Sign[] {
  return plan.districts.map(({ district, rect, mass, buildings }) => {
    const text = labels[district.path] || district.label || plainFolderName(district.path);
    return {
      key: `d:${district.path}`,
      x: rect.x + rect.w / 2,
      y: mass + 2.2,
      z: rect.z + rect.d / 2,
      text,
      detail: district.path === "(root)" ? "top folder" : shortPath(district.path),
      kind: "district",
      priority: buildings.length + rect.w * rect.d * 0.05,
    };
  });
}

// Plain names for folders, used until the AI has named them (or when there's no AI).
const PLAIN: Record<string, string> = {
  src: "Main code", source: "Main code", lib: "Shared code", libs: "Shared code", pkg: "Packages", packages: "Packages", internal: "Internal code", cmd: "Commands", bin: "Commands",
  app: "App pages", apps: "Apps", pages: "Pages", components: "Interface parts", ui: "Interface parts", views: "Screens", screens: "Screens", layouts: "Page layouts", templates: "Page templates",
  api: "API", ai: "AI", sdk: "SDK", cli: "Command line", routes: "Routes", controllers: "Request handlers", handlers: "Request handlers", middleware: "Middleware", server: "Server", client: "Client", services: "Services", models: "Data models", schemas: "Data shapes", types: "Data shapes",
  utils: "Helpers", util: "Helpers", helpers: "Helpers", hooks: "Hooks", common: "Shared code", shared: "Shared code", core: "Core", config: "Settings", configs: "Settings", db: "Database", database: "Database", prisma: "Database", migrations: "Database changes", supabase: "Database",
  test: "Tests", tests: "Tests", __tests__: "Tests", spec: "Tests", e2e: "Full app tests", "test-d": "Type tests", testdata: "Test data", fixtures: "Test data", benchmarks: "Speed tests", benchmark: "Speed tests", fuzzing: "Random input tests",
  docs: "Documentation", doc: "Documentation", examples: "Examples", example: "Examples", samples: "Examples", demo: "Demo", content: "Written content", blog: "Blog",
  public: "Public files", static: "Public files", assets: "Images and media", images: "Images", img: "Images", media: "Media", fonts: "Fonts", styles: "Styles", css: "Styles", scss: "Styles", js: "Page scripts",
  scripts: "Helper scripts", tools: "Tools", vendor: "Outside libraries", bower_components: "Outside libraries", dist: "Built files", build: "Built files", out: "Built files", ci: "Automation", ".github": "GitHub automation", ".husky": "Commit checks", i18n: "Translations", locales: "Translations", translations: "Translations", plugins: "Plugins", extensions: "Extensions",
};

/** "src/flask/json" → "Json", "tests" → "Tests", ".github/workflows" → "Workflows" */
export function plainFolderName(path: string): string {
  if (path === "(root)") return "Town hall"; // the readme, the licence and the settings live here
  const parts = path.split("/");
  const last = parts[parts.length - 1];
  const known = Object.hasOwn(PLAIN, last.toLowerCase()) && PLAIN[last.toLowerCase()]; // a folder can be called "constructor"
  if (known) {
    // "packages/ui/src" would be one of many "Main code" signs, so say which one it is.
    const parent = parts[parts.length - 2];
    return parent && !Object.hasOwn(PLAIN, parent.toLowerCase()) ? `${tidy(parent)}: ${known === known.toUpperCase() ? known : known.toLowerCase()}` : known;
  }
  return tidy(last);
}

/** "compiler/packages/plugin/src/fixtures" → "compiler/…/src/fixtures" */
export function shortPath(path: string, longest = 34): string {
  if (path.length <= longest) return path;
  const parts = path.split("/");
  const end = parts.slice(-2).join("/");
  const short = parts.length > 3 ? `${parts[0]}/…/${end}` : end;
  return short.length <= longest ? short : `…${short.slice(1 - longest)}`;
}

function tidy(name: string): string {
  const words = name.replace(/^[._]+/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_.]+/g, " ").trim() || name;
  return words.charAt(0).toUpperCase() + words.slice(1);
}
