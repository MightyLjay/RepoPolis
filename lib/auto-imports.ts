// Finds roads that no import says. Nuxt, and two plugins for Vite, let every file use the project's components and
// helpers by their name alone. SvelteKit gives a page the data that the file next to it gets.
import type { ReadFile } from "./names.ts";
import { dirOf } from "./paths.ts";
import { codeOnly } from "./symbols.ts";
import { withoutComments } from "./urls.ts";
import { nameOfFile } from "./words.ts";

/** The settings of a project that works like this. A Vite project only does with one of the plugins. */
const SETTINGS = /(^|\/)(nuxt|vite)\.config\.[cm]?[jt]s$/;
const PLUGINS = /["'](unplugin-vue-components|unplugin-auto-import|vite-plugin-components)\b/;
const COMPONENT = /(?:^|\/)components\/(.+)\.(?:vue|[jt]sx?)$/;
/** Files whose names other files can use: "composables/useCart.ts" and Pinia's "stores/cart.ts". */
const HELPERS = /(^|\/)(composables|utils|stores)\/.+\.[cm]?[jt]s$/;
const EXPORTED = /^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([\w$]+)/gm;
const isOnServer = (path: string) => /(^|\/)server\//.test(path);

/** What one project offers by name: a name in small letters → the file, or "" when several files have it. */
interface Offers {
  components: Map<string, string>;
  helpers: Map<string, string>;
  serverHelpers: Map<string, string>;
}

export class AutoImports {
  /** The folder with the settings → what's in it. */
  private projects = new Map<string, Offers>();
  private paths: Set<string>;

  constructor(files: ReadFile[]) {
    this.paths = new Set(files.map((f) => f.source.path));
    for (const { source } of files) {
      if (!SETTINGS.test(source.path) || (/vite\.config/.test(source.path) && !PLUGINS.test(source.content))) continue;
      this.projects.set(dirOf(source.path), { components: new Map(), helpers: new Map(), serverHelpers: new Map() });
    }
    if (!this.projects.size) return;
    const shortNames: [Offers, string, string][] = [];
    for (const { source: { path, content } } of files) {
      const project = this.projectOf(path);
      if (!project || /\.d\.ts$|\.(test|spec|stories)\./.test(path)) continue;
      const component = COMPONENT.exec(path)?.[1];
      if (component) {
        offer(project.components, componentName(component), path);
        shortNames.push([project, plainName(nameOfFile(component)), path]);
      } else if (HELPERS.test(path)) {
        const names = isOnServer(path) ? project.serverHelpers : project.helpers;
        for (const [, name] of content.matchAll(EXPORTED)) offer(names, name, path);
        if (/^export default\b/m.test(content)) offer(names, nameOfFile(path).replace(/\.\w+$/, ""), path);
      }
    }
    // Some projects leave the folder out of the name. The whole name comes first.
    const whole = new Map([...this.projects.values()].map((project) => [project, new Set(project.components.keys())]));
    for (const [project, name, path] of shortNames) if (!whole.get(project)!.has(name)) offer(project.components, name, path);
  }

  /** The nearest folder with settings above a file. */
  private projectOf(path: string): Offers | undefined {
    for (let dir = dirOf(path); ; dir = dirOf(dir)) {
      const project = this.projects.get(dir);
      if (project || !dir) return project;
    }
  }

  /** Files that a file uses without saying where they are. */
  filesUsedBy({ source: { path, content }, language }: ReadFile): string[] {
    const page = /^(.*\/)?(\+(?:page|layout))(?:@[^/]*)?\.svelte$/.exec(path);
    if (page) return [".server.js", ".server.ts", ".js", ".ts"].map((end) => `${page[1] ?? ""}${page[2]}${end}`).filter((file) => this.paths.has(file));
    if (!["vue", "javascript", "typescript", "tsx"].includes(language)) return [];
    const project = this.projectOf(path);
    if (!project) return [];
    const found = new Set<string>();
    if (language === "vue") {
      // "<MediaCard>" and "<media-card>" are the same one. In code, "ref<Card>" is a type.
      for (const [, tag] of withoutComments(content).matchAll(/(?<![\w$.])<([A-Z]\w*|[a-z]\w*(?:-\w+)+)(?=[\s/>])/g)) {
        const name = plainName(tag);
        found.add(project.components.get(name) ?? project.components.get(name.replace(/^lazy/, "")) ?? "");
      }
    }
    const helpers = isOnServer(path) ? project.serverHelpers : project.helpers;
    if (helpers.size) {
      const code = language === "vue" ? content : codeOnly(language, content);
      const own = namesOfItsOwn(content);
      for (const [name] of code.matchAll(/(?<![\w$.])[A-Za-z_$][\w$]*(?=\(|\.value\b)/g)) if (!own.has(name)) found.add(helpers.get(name) ?? "");
    }
    return [...found].filter(Boolean);
  }
}

function offer(names: Map<string, string>, name: string, path: string): void {
  const known = names.get(name);
  names.set(name, known === undefined || known === path ? path : "");
}

const plainName = (name: string) => name.replace(/\.[^]*$/, "").replace(/[^A-Za-z\d]/g, "").toLowerCase();

/** "media/Card.vue" is <MediaCard>, and "photo/PhotoModal.vue" is <PhotoModal>: a folder that the file's name starts with isn't said twice. */
function componentName(path: string): string {
  const parts = path.split("/").map(plainName);
  const file = parts.pop()!;
  const folders = file === "index" ? parts.slice(0, -1) : parts;
  const last = file === "index" ? parts[parts.length - 1] ?? file : file;
  for (let i = 0; i < folders.length; i++) if (last.startsWith(folders.slice(i).join(""))) return folders.slice(0, i).join("") + last;
  return folders.join("") + last;
}

/** Names that a file declares or imports itself. Those aren't the project's helpers. */
function namesOfItsOwn(content: string): Set<string> {
  const names = new Set(Array.from(content.matchAll(/\b(?:const|let|var|function\*?|class|import)\s+([\w$]+)/g), (m) => m[1]));
  for (const [, list] of content.matchAll(/\b(?:const|let|var|import|type)\s*\{([^{}]{0,2000})\}/g)) {
    for (const part of list.split(",")) names.add(/(?<![\w$])[\w$]+$/.exec(part.split("=")[0].trim())?.[0] ?? "");
  }
  return names;
}
