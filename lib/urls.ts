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
const IS_PAGE = new RegExp(`\\.(?:${PAGE})(?:[?#]|$)`, "i");

/**
 * Page and media names inside any code, like location.href = "about.html" or "images/logo.png".
 * We can't be sure what they mean, so they only become roads when such a file really exists.
 */
export function quotedUrls(content: string): UrlRef[] {
  const text = withoutComments(content);
  return QUOTED_FILES.flatMap((pattern) =>
    // "icons/#{$name}.svg" in SCSS or Ruby: the name is only known when the code runs.
    [...text.matchAll(pattern)].filter(([, name]) => !/[#@$]\{/.test(name)).map(([, name]) => {
      const url = name.trim().replace(/^location:\s*/i, ""); // PHP: header("Location: login.php")
      return { url, link: IS_PAGE.test(url), estimated: true, guess: true };
    }),
  );
}

/** Drops <!-- ... --> so images and links that were switched off don't become roads. */
function withoutComments(content: string): string {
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
