// Tells what people see of a project: its pages, windows and screens, and what goes around them. "How are pages shown?"
// is about those, and not about "PagedResponse.java", which is page 2 of a long list.
import { pageByFile, pageByFolder } from "./file-routes.ts";
import { FILLED_IN, filledInto, isEmail, pageOfApp, pageRole } from "./files.ts";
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
const WHEN_IT_GOES_WRONG = /error|exception|crash|not[-_]?found|(access|permission)[-_]?denied|unauthori[sz]ed|^[45]\d\d\./i;

/** "This page hides the content of the folder." */
const KEEPS_OUT = /^(403|forbidden|directory (access|listing))|\bhides the content\b/i;

/** Where the pages of an app made with React, React Native or Flutter are. And "components/Layout.js" goes around them, though it isn't with them. */
function isInAnApp(folders: string[], name: string): boolean {
  if (!/\.([jt]sx?|dart)$/.test(name)) return false;
  return /^[A-Z]\w*(Page|Screen)\.[jt]sx$/.test(name) || folders.some((folder, i) => /^(pages|screens|views)$/i.test(folder) && folders[i + 1] !== "api")
    || (folders.includes("app") && /^(page|layout)\.[jt]sx?$/.test(name))
    || (folders.some((folder) => /^(components|layouts?)$/i.test(folder)) && /Layout\.[jt]sx?$/.test(name));
}

/** True for a page that a tool for apps draws, such as React, Vue or Flutter. */
export const isDrawn = ({ path, language }: RepoFile) => /^(vue|svelte|tsx|dart)$/.test(language) || isInAnApp(path.split("/").slice(0, -1), nameOfFile(path));

/** What someone sees of this file, or nothing for a file that only works behind the pages. */
export function showingOf(file: RepoFile): Showing | undefined {
  const { path, language, onScreen, web } = file, folders = path.split("/").slice(0, -1), name = nameOfFile(path);
  if (file.made || !file.bytes || isNoPage(file) || isEmail(path) || filledInto(path) || /^_View(Start|Imports)\./i.test(name) || (language === "html" && KEEPS_OUT.test(file.about ?? ""))) return undefined;
  const less = WHEN_IT_GOES_WRONG.test(name) ? 0.4 : 1;
  if (onScreen === "window" || onScreen === "screen") return { tells: 7 * less, does: `It's a ${onScreen} of the app.` };
  const byFile = pageByFile(file);
  if (byFile) {
    const inside = byFile.address.split("/").filter(Boolean).length; // "/settings/profile" is two steps away from the home page, and tells less about the site
    return byFile.is === "answer" ? undefined : byFile.is === "frame" ? { tells: 9 - 2 * Math.min(inside, 3), does: "It goes around other pages." } : { tells: (8 - Math.min(inside, 4)) * less, does: "It's a page." };
  }
  if (!FILLED_IN.test(path) && !PAGES.test(language) && web?.is !== "page" && !isInAnApp(folders, name)) return undefined;
  // Something in the folder "pages" that isn't one: "pages/home/components/Hero.jsx" is a part of it, and "pages/useCart.js" isn't to be seen.
  const isBeside = /^(tsx|javascript|typescript)$/.test(language) && folders.some((folder) => /^(pages|screens|views)$/i.test(folder)) && !pageOfApp(path) && !/^(_app|\[|page\.|\w*layout\.)/i.test(name);
  if (isBeside && language !== "tsx" && !file.draws) return undefined;
  const role = pageRole(path) ?? (web?.is === "part" || isBeside ? "part" : AROUND.test(name) ? "layout" : undefined);
  // A file of Vue or Svelte outside the folders for pages is a button or a menu.
  if (role === "part" || (!role && /^(vue|svelte|astro)$/.test(language) && !folders.some((folder) => FOR_PAGES.test(folder)))) return { tells: 3 * less, does: "It's a part of a page." };
  return role === "layout" ? { tells: 9, does: "It goes around other pages." } : { tells: (/^(index|home|\+?page)\.\w/i.test(name) ? 8 : 7) * less, does: "It's a page." };
}

/** Folders that only say where the site is, and not which part of it: "public/index.html". */
const ONLY_A_PLACE = /^(src|app|web|www|site|client|frontend|public|html|static|content|templates?|views?|pages|home|main|resources|wwwroot|webroot|webapp|webcontent)$/i;
const HOME = /^(frm|form)?(home|main|dashboard)([-_]?(page|screen|view|index|window|form|frame|menu|activity))?\.\w/i;
/** Every site has these, so they say little about this one. */
const TO_COME_IN = /(log|sign)[-_]?(in|up|on|out)|regist(er|ration)|password|verify|onboarding/i;
/** What goes around every page, and not only around some: "default.html", "MainLayout.vue", "_app.tsx". */
const AROUND_ALL = /^(_app|[-_]?(main|default|app)?[-_]?layouts?|default|master|main|base(of|_generic)?|theme)\.\w/i;

/** And the folders that hold what goes around pages. In "templates/account/base.html" it only goes around the pages of an account. */
const FOR_LAYOUTS = /^([-_]?layouts?|shared|components?|_?includes|partials|base|common|ui|core)$/i;
/** In an app that draws its own pages, the only thing in "index.html" is the place where they come. */
const isShell = ({ path }: RepoFile) => /^index\.html$/i.test(nameOfFile(path));

/** The address of a page, when its path says so: "app/(shop)/cart/page.tsx" is at "/cart", and "pages/blog/index.astro" at "/blog". */
function addressOf(file: RepoFile): string | undefined {
  const known = pageByFile(file)?.address ?? pageByFolder(file.path)?.address;
  if (known) return known;
  return /(?:^|\/)pages\/((?:[^/]+\/)*[^/]+)\.(?:astro|vue|[jt]sx?)$/.exec(file.path)?.[1].replace(/(^|\/)index$/, "").replace(/^(?!\/)/, "/");
}

/**
 * Where a page stands in its site, as points for the order in an answer: the home page comes first, then what goes around every page,
 * and then the other pages, those close to the home page before the ones deep in the settings.
 */
export function placeInSite(file: RepoFile, does: string, drawsItself: boolean): number {
  const name = nameOfFile(file.path), folders = file.path.split("/").slice(0, -1), address = addressOf(file);
  // "[locale]" is the language of the page, and "[[...sign-in]]" stands for whatever comes after "/sign-in".
  const steps = address?.split("/").filter((part, i) => part && !(i === 1 && /^\[+(\.\.\.)?(locale|lang|lng)\]+$/.test(part)) && !/^\[\[/.test(part)).length;
  const around = does.startsWith("It goes around");
  if (WHEN_IT_GOES_WRONG.test(name) || address === "/*") return 2;
  if (does.startsWith("It's a part")) return 3;
  // "(auth)/layout.tsx" has no address of its own, but it only goes around the pages in "(auth)".
  const isPlace = (folder = "") => !folder || ONLY_A_PLACE.test(folder) || FOR_LAYOUTS.test(folder);
  if (around) return (steps === undefined ? AROUND_ALL.test(name) && (folders.length < 2 || isPlace(folders.at(-1))) : !steps && !/^\(.*\)$/.test(folders.at(-1) ?? "")) ? 9 : 6;
  if (drawsItself && isShell(file)) return 5;
  const isForAdmins = folders.some((folder) => /^(admin|user|backend)$/i.test(folder));
  const isHome = steps === 0 || (HOME.test(name) || (/^index\.\w/i.test(name) && (folders.length < 2 || ONLY_A_PLACE.test(folders.at(-1)!)))) && (steps ?? 0) < 2 && !isForAdmins;
  return isHome ? 10 : 8 - Math.min(steps ?? 1, 4) * 0.5 - (TO_COME_IN.test(address ?? name) ? 2 : 0) - (isForAdmins ? 2 : 0);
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

/** With so many pages, a project is there to show them, also when it has a big server beside them. */
const MANY_PAGES = 12;

/** What works behind the pages, in a project that is mostly there to show some: everything that isn't a page and doesn't lead to one. */
export function behindThePages({ files, edges }: RepoMap, own: (file: RepoFile) => boolean): (file: RepoFile) => boolean {
  const code = files.filter((f) => f.parsedBy !== "none" && own(f)), shown = new Set(files.filter((f) => own(f) && showingOf(f)).map((f) => f.path));
  if (shown.size < 3 || (shown.size < MANY_PAGES && shown.size * 12 < code.length)) return () => false;
  const leads = new Set(edges.filter((e) => shown.has(e.to)).map((e) => e.from));
  const isFrame = (file: RepoFile) => AROUND.test(nameOfFile(file.path)) && isDrawn(file); // "components/layout.tsx"
  return (file) => !shown.has(file.path) && !isFrame(file) && (!leads.has(file.path) || WHEN_IT_GOES_WRONG.test(nameOfFile(file.path)));
}
