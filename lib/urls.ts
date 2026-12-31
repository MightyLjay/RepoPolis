// Finds the addresses a file uses: links to other pages, stylesheets, scripts, images and fonts.
// lib/resolve.ts then works out which file in the repo each address points to.

import { MEDIA_EXTENSIONS } from "./files.ts";

export interface UrlRef {
  url: string;
  /** True for links that open another page, false for things a page loads, like images. */
  link: boolean;
  /** True when it was found by searching text instead of by tree-sitter. */
  estimated: boolean;
  /** True when it's only a file name in quotes, so we don't know which folder it starts from. */
  guess?: boolean;
  /** For the name of a page that is filled in, without its folder and its ending, like "users/login": the folders it can be in. */
  view?: readonly string[];
}

/** Tags that send people to another page, or show one inside this page. */
const LINK_TAGS = new Set(["a", "area", "form", "frame", "iframe"]);
const URL_ATTRIBUTES = new Set(["href", "xlink:href", "src", "data-src", "action", "poster", "data", "background"]);

const usable = (url: string) => url !== "" && !url.startsWith("#") && !url.startsWith("data:");

/** The addresses in one HTML attribute, e.g. tag "img", attribute "src". */
export function attributeUrls(tag: string, attribute: string, value: string, estimated = false): UrlRef[] {
  const name = attribute.toLowerCase();
  let urls: string[] = [];
  if (name === "style") urls = cssUrls(value);
  // srcset lists several sizes: "small.jpg 480w, large.jpg 1080w"
  else if (name === "srcset" || name === "data-srcset") urls = value.split(",").map((part) => part.trim().split(/\s+/)[0]);
  else if (URL_ATTRIBUTES.has(name)) urls = [value.trim()];
  const link = LINK_TAGS.has(tag.toLowerCase());
  return urls.filter(usable).map((url) => ({ url, link, estimated }));
}

/** Takes the address out of CSS's url(...), with or without quotes. */
/** The address inside url(…). Empty when a variable fills it in, like url("#{$path}/a.png"): that's only known later. */
export function unwrapCssUrl(text: string): string {
  if (/[#@]\{|\$[\w-]|@[\w-]/.test(text)) return "";
  return text.trim().replace(/^\(|\)$/g, "").trim().replace(/^["']|["']$/g, "");
}

function cssUrls(css: string): string[] {
  return [...upTo(css, /url\(/gi, ")", 2000)].map(([, inside]) => unwrapCssUrl(`(${inside})`));
}

/**
 * Each match of `start`, with the text after it up to the next `end`, when that's at most `most` letters away.
 * The same as the pattern start[^end]{0,most}end, in one pass: that pattern reads up to `most` letters again
 * from every start, and a file made of starts without an end took 20 seconds.
 */
function* upTo(text: string, start: RegExp, end: string, most: number): Generator<[RegExpExecArray, string]> {
  let next = -Infinity, after = 0;
  for (const m of text.matchAll(start)) {
    if (m.index < after) continue; // inside the one before it
    const from = m.index + m[0].length;
    if (next < from) {
      const at = text.indexOf(end, from);
      next = at < 0 ? Infinity : at; // found once for all the starts before it
    }
    if (next - from > most) continue;
    after = next + end.length;
    yield [m, text.slice(from, next)];
  }
}

/** HTML addresses by text search, for files that mix HTML with other code, like PHP and Vue. */
export function tagUrls(content: string): UrlRef[] {
  const found: UrlRef[] = [];
  for (const [[, tag], attributes] of upTo(withoutComments(content), /<([a-z][\w-]{0,50})\s/gi, ">", 2000)) {
    for (const [, name, double, single] of attributes.matchAll(/(?<![\w:-])([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      found.push(...attributeUrls(tag, name, double ?? single, true));
    }
  }
  return found;
}

const PAGE = "html?|php";
const MEDIA = MEDIA_EXTENSIONS.join("|");
const FILE_NAME = `[^\\n]{1,300}?\\.(?:${PAGE}|${MEDIA})(?:[?#][^\\n]{0,300}?)?`;
// One pattern per kind of quote, because the name can't contain the quote that ends it.
const QUOTED_FILES = [["\"", "\""], ["'", "'"], ["`", "`"], ["\\(", "\\)"]].map(
  ([open, close]) => new RegExp(`${open}(${FILE_NAME.replaceAll("[^\\n]", `[^\\n${close}${open}]`)})${close}`, "gi"),
);
/** The same for styles and scripts. Only pages with gaps name those in the middle of code, like `{% static "main.css" %}`. */
const QUOTED_CODE = /(["'])([^"'\n]{1,200}\.(?:css|js))\1/g;
/** What's filled in before an address: `{{ site.baseurl }}/style.css`, `<%= root %>/style.css`. */
const FILLED_IN = /^(?:\{\{[^{}]*\}\}|<%[^%]*%>|<\?[^?]*\?>)(?=[\w/])/;
const IS_PAGE = new RegExp(`\\.(?:${PAGE})(?:[?#]|$)`, "i");

/**
 * Page and media names inside any code, like location.href = "about.html" or "images/logo.png".
 * We can't be sure what they mean, so they only become roads when such a file really exists.
 */
export function quotedUrls(content: string, language = ""): UrlRef[] {
  const text = withoutComments(content);
  const patterns = language === "html" || language === "php" ? [...QUOTED_FILES, QUOTED_CODE] : QUOTED_FILES;
  return patterns.flatMap((pattern) =>
    // "icons/#{$name}.svg" in SCSS or Ruby: the name is only known when the code runs.
    Array.from(text.matchAll(pattern), (found) => found.at(-1)!).filter((name) => !/[#@$]\{/.test(name)).map((name) => {
      const url = name.trim().replace(/^location:\s*/i, "").replace(FILLED_IN, ""); // PHP: header("Location: login.php")
      return { url, link: IS_PAGE.test(url), estimated: true, guess: true };
    }),
  );
}

const NAME = String.raw`(["'\`])([\w@./:-]{1,200})\1`;
/** Where code shows a page by its name: Express's `res.render("login")`, Laravel's `view("posts.index")`. */
const SHOWS: Record<string, RegExp[]> = {
  javascript: [new RegExp(String.raw`\b(?:res|resp|response|reply|ctx|context|this)(?:\.(?:status|code|type)\([^()\n]{0,80}\))?\.(?:render|view)\(\s*${NAME}`, "g")],
  php: [
    new RegExp(String.raw`(?:\bview|\bView::make|\bInertia::render|\binertia|->view|->render(?:View|Form)?)\(\s*${NAME}`, "g"),
    new RegExp(String.raw`\bRoute::(?:view|inertia)\(\s*["'][^"'\n]{0,200}["']\s*,\s*${NAME}`, "g"),
    new RegExp(String.raw`#\[Template\(\s*${NAME}`, "g"),
  ],
};
SHOWS.typescript = SHOWS.javascript;
/**
 * Where such pages are: for the servers Express, Laravel, CodeIgniter and Symfony, for Laravel with Vue or React, and for
 * the site makers Hexo, Eleventy and Shopify.
 */
const PAGES = ["views/", "templates/", "src/views/", "app/views/", "app/Views/", "application/views/", "resources/views/", "resources/js/Pages/", "resources/js/pages/", "layout/", "_includes/", "snippets/"];
/** For Jekyll and Hugo, which look in one place only. */
const JEKYLL_PARTS = ["_includes/"], HUGO_PARTS = ["layouts/_partials/", "layouts/partials/"], HUGO_BASE = ["layouts/_default/", "layouts/"];
/** The lines between "---" at the top of a page can name its layout. Eleventy keeps layouts between the parts. */
const LAYOUT = /^\uFEFF?---[ \t]*\r?\n(?:(?!---|layout[ \t]*:)[^\n]*\n){0,60}layout[ \t]*:[ \t]*(["']?)([\w./-]{1,200})/g;
const LAYOUTS = ["_layouts/", "_includes/", "_includes/layouts/"];
/** Where one page takes in another: a layout around it, or a part such as the menu. */
const TAKES_IN: Record<string, (RegExp | [RegExp, readonly string[]])[]> = {
  html: [
    [LAYOUT, LAYOUTS],
    [/\{%-?\s*include(?:_cached)?\s+()(\w[\w./-]{0,200})/g, JEKYLL_PARTS],
    [/\bpartial(?:Cached)?\s+(")([\w./-]{1,200})"/g, HUGO_PARTS],
    [new RegExp(String.raw`\{%-?\s*section\s+${NAME}`, "g"), ["sections/"]],
    new RegExp(String.raw`<%[-=_]?\s*(?:include|layout|partial)\(\s*${NAME}`, "g"),
    /<%[-=_]?\s*include\s+()([\w./-]{1,200})/g,
    /\{\{~?#?>\s*(["']?)([\w./-]{1,200})/g,
    new RegExp(String.raw`\{%-?\s*(?:extends|include|import|from|embed|use|render)\s+${NAME}`, "g"),
    new RegExp(String.raw`\binclude\(\s*${NAME}`, "g"),
  ],
  markdown: [[LAYOUT, LAYOUTS]],
  pug: [/^[ \t]*(?:extends|include)(?::[\w-]+)?[ \t]+()([\w./-]{1,200})/gm],
  php: [new RegExp(String.raw`@(?:extends|component|each|include(?:If|When|Unless|First)?) ?\([^"'\n]{0,100}${NAME}`, "g")],
};
/** `<x-app-layout>` in Laravel is the page "components/app-layout". */
const COMPONENT = /<x-([a-z][\w.-]{0,100})/g;

/** The pages that code shows by their name. Like a guess, such a name only becomes a road when there's a file for it. */
export function viewNames(language: string, content: string): UrlRef[] {
  const shown = SHOWS[language] ?? [], taken = TAKES_IN[language] ?? [];
  if (!shown.length && !taken.length) return [];
  const found = (url: string, link: boolean, view: readonly string[]): UrlRef => ({ url, link, estimated: true, guess: true, view });
  const names = (patterns: (typeof taken), link: boolean): UrlRef[] =>
    patterns.flatMap((one) => {
      const [pattern, folders] = one instanceof RegExp ? [one, PAGES] : one;
      return Array.from(content.matchAll(pattern), ([, , url]) => found(url, link, folders));
    });
  const parts = language === "php" ? Array.from(content.matchAll(COMPONENT), ([, name]) => found(`components.${name}`, false, PAGES)) : [];
  // Hugo puts every page that says what its "main" is into the page called "baseof".
  if (language === "html" && /\{\{-?\s*define\s+"main"/.test(content)) parts.push(found("baseof", false, HUGO_BASE));
  return [...names(shown, true), ...names(taken, false), ...parts];
}

/** Drops <!-- ... --> so images and links that were switched off don't become roads. */
export function withoutComments(content: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = content.indexOf("<!--", at);
    const close = open === -1 ? -1 : content.indexOf("-->", open + 4);
    if (close === -1) return out + content.slice(at); // a comment that never ends isn't one
    out += content.slice(at, open);
    at = close + 3;
  }
}
