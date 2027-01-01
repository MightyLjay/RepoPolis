// Tells what people see of a project: its pages, windows and screens, and what goes around them. "How are pages shown?"
// is about those, and not about "PagedResponse.java", which is page 2 of a long list.
import { pageByFile } from "./file-routes.ts";
import { FILLED_IN, pageRole } from "./files.ts";
import type { RepoFile, RepoMap } from "./types.ts";
import { cutAtCapitals, nameOfFile } from "./words.ts";

export interface Showing {
  /** How much the file should count at least, when someone asks about pages. */
  tells: number;
  /** "It's a page." */
  does: string;
}

const PAGES = /^(html|vue|svelte|astro|pug)$/;
const FOR_PAGES = /^(pages|screens|views|routes)$/i;
/** What goes around the pages, by its name: "_app.tsx", "base_generic.html", "AuthLayout.vue". */
const AROUND = /^(_app|_?[Ll]ayout|default|master|base(of|_\w+)?)\.\w+$|[a-z]Layout\.\w+$/;
/** What people see when something goes wrong comes last. */
const WHEN_IT_GOES_WRONG = /error|exception|not[-_]?found|^[45]\d\d\./i;

/** Where the pages of an app made with React, React Native or Flutter are. And "components/Layout.js" goes around them, though it isn't with them. */
function isInAnApp(folders: string[], name: string): boolean {
  if (!/\.([jt]sx?|dart)$/.test(name)) return false;
  return folders.some((folder, i) => /^(pages|screens|views)$/i.test(folder) && folders[i + 1] !== "api")
    || (folders.includes("app") && /^(page|layout)\.[jt]sx?$/.test(name))
    || (folders.some((folder) => /^(components|layouts?)$/i.test(folder)) && /Layout\.[jt]sx?$/.test(name));
}

/** What someone sees of this file, or nothing for a file that only works behind the pages. */
export function showingOf(file: RepoFile): Showing | undefined {
  const { path, language, onScreen, web } = file, folders = path.split("/").slice(0, -1), name = nameOfFile(path);
  if (file.made || !file.bytes || isNoPage(file)) return undefined;
  const less = WHEN_IT_GOES_WRONG.test(name) ? 0.4 : 1;
  if (onScreen === "window" || onScreen === "screen") return { tells: 7 * less, does: `It's a ${onScreen} of the app.` };
  const byFile = pageByFile(file);
  if (byFile) {
    const inside = byFile.address.split("/").filter(Boolean).length; // "/settings/profile" is two steps away from the home page, and tells less about the site
    return byFile.is === "answer" ? undefined : byFile.is === "frame" ? { tells: 9 - 2 * Math.min(inside, 3), does: "It goes around other pages." } : { tells: (8 - Math.min(inside, 4)) * less, does: "It's a page." };
  }
  if (!FILLED_IN.test(path) && !PAGES.test(language) && web?.is !== "page" && !isInAnApp(folders, name)) return undefined;
  const role = pageRole(path) ?? (web?.is === "part" ? "part" : AROUND.test(name) ? "layout" : undefined);
  // A file of Vue or Svelte outside the folders for pages is a button or a menu.
  if (role === "part" || (!role && /^(vue|svelte|astro)$/.test(language) && !folders.some((folder) => FOR_PAGES.test(folder)))) return { tells: 3 * less, does: "It's a part of a page." };
  return role === "layout" ? { tells: 9, does: "It goes around other pages." } : { tells: (/^(index|home|\+?page)\.\w/i.test(name) ? 8 : 7) * less, does: "It's a page." };
}

/**
 * True for a file with "page" or "view" in its name that means something else. Page 2 of a long list is another kind of page:
 * "PagedResponse", "Pager.java", "usePagination.js", "PageResult". A "view model" is what a page gets to show, and an "error page"
 * comes when there's no page to show.
 */
export function isNoPage({ path }: RepoFile): boolean {
  const words = cutAtCapitals(nameOfFile(path).replace(/\.\w+$/, "")).toLowerCase().split(/[^a-z]+/).filter(Boolean), last = words.at(-1) ?? "";
  const has = (pattern: RegExp) => words.some((word) => pattern.test(word));
  if (has(/^(pager|paged|pageable|paginat|viewmodel)/)) return true;
  return (has(/^pages?$/) && (has(/^(cursor|error|exception)s?$/) || /^(bean|dto|info|number|query|request|response|result|size|util|vo)s?$/.test(last))) || (has(/^views?$/) && /^models?$/.test(last));
}

/** What works behind the pages, in a project that is mostly there to show some: everything that isn't a page and doesn't lead to one. */
export function behindThePages({ files, edges }: RepoMap, own: (file: RepoFile) => boolean): (file: RepoFile) => boolean {
  const code = files.filter((f) => f.parsedBy !== "none" && own(f)), shown = new Set(files.filter((f) => own(f) && showingOf(f)).map((f) => f.path));
  if (shown.size < 3 || shown.size * 10 < code.length) return () => false;
  const leads = new Set(edges.filter((e) => shown.has(e.to)).map((e) => e.from));
  return ({ path }) => !shown.has(path) && !leads.has(path);
}
