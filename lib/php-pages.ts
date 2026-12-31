// Websites in plain PHP, made without a toolkit. Every file is an address of its own there, and most have no functions
// with a name. So what a file is for has to come from what it does: it shows a page, it's a part that many pages share,
// or it saves what someone filled in and sends them on.
import { dirOf } from "./paths.ts";
import type { ReadFile } from "./names.ts";
import type { Resolver } from "./resolve.ts";
import type { RepoFile } from "./types.ts";

type OnTheWeb = NonNullable<RepoFile["web"]>;

const isPhp = (path: string) => /\.(php\d?|phtml|inc)$/i.test(path);
/** What's between "<?php" and "?>". The last one often doesn't end. */
const CODE = /<\?(?!xml)[^]*?(?:\?>|$)/g;
/** Texts stay, because the database is asked in them. Every ending is optional, so a missing one can't make this slow. */
const TEXT_OR_COMMENT = /"(?:\\[^]|[^"\\])*(?:"|$)|'(?:\\[^]|[^'\\])*(?:'|$)|\/\*[^]*?(?:\*\/|$)|\/\/.*|#(?!\[).*/g;

const TAG = /<\/?(?:!doctype|html|head|body|title|link|meta|form|table|tr|td|div|main|section|article|aside|header|footer|nav|h[1-6]|p|ul|ol|li|a|img|span|button|input|label|center)\b/i;
const WHOLE_PAGE = /<(?:!doctype|html|body)\b/i;
const FORM = /<form\b/i;
const PASSWORD = /\btype\s{0,9}=\s{0,9}\\?["']?password\b/gi, LOG_IN = /\b(?:log|sign)[\s_-]?in\b/i;
/**
 * A form with one password. Someone who makes an account or changes a password types it twice. A page about something else
 * can have a small window to log in beside its own form, but on the first page that's what it's for.
 */
function isForLogin(path: string, page: string): boolean {
  const forms = page.split(FORM).slice(1).map((form) => form.split(/<\/form/i, 1)[0]);
  return (forms.length === 1 || /(^|\/)index\.\w+$|log_?in|sign_?in/i.test(path)) && forms.some((form) => form.match(PASSWORD)?.length === 1 && LOG_IN.test(form));
}
const ASKED = /\$_(?:POST|FILES|GET|REQUEST)\b/, SENT = /\$_(?:POST|FILES)\b/;
const CONNECTS = /\b(?:mysqli?_p?connect|pg_connect|oci_connect|sqlsrv_connect)\s{0,9}\(|\bnew\s{1,9}\\?(?:mysqli|PDO)\s{0,9}\(/i;
const LOGS_OUT = /\bsession_(?:destroy|unset)\s{0,9}\(/;
const CALLED_LOGOUT = /(^|[/_-])(log|sign)[_-]?(out|off)\.\w+$/i;
/** Only for who is logged in: `if (!isset($_SESSION["user"]))`, and then the visitor goes somewhere else. */
const NOT_LOGGED_IN = /(?:!\s{0,9}isset|\bempty|!)\s{0,9}\(?\s{0,9}\$_SESSION\b|\$_SESSION\[[^\]\n]{0,80}\]\s{0,9}(?:={2,3}|!={1,2})/;
const SENDS_ON = /\blocation\b/i;
const CHANGES: [NonNullable<OnTheWeb["saves"]>["how"], RegExp][] = [
  ["adds to", /\b(?:insert\s{1,9}(?:ignore\s{1,9})?|replace\s{1,9})into\s{1,9}[`"[]?(\w{1,64})/gi],
  ["changes", /\bupdate\s{1,9}[`"[]?(\w{1,64})[`"\]]?\s{1,9}set\b/gi],
  ["deletes from", /\bdelete\s{1,9}(?:[\w.,*]{1,100}\s{1,9})?from\s{1,9}[`"[]?(\w{1,64})/gi],
];

interface Known {
  /** Other files take this one in. */
  isShown: boolean;
  /** Another file has a link to it. */
  isLinked: boolean;
  /** How many files it takes in. */
  brings: number;
}

/** What a file in PHP does for a visitor, and `undefined` when that's not clear or when it holds functions and classes for other code. */
function jobOf({ path, lines, symbols = [] }: Pick<RepoFile, "path" | "lines" | "symbols">, content: string, { isShown, isLinked, brings }: Known): OnTheWeb | undefined {
  if (!isPhp(path) || symbols.some((s) => s.kind === "class" || s.kind === "type")) return undefined;
  const page = content.replace(CODE, "\n"); // what stands around the code, for the browser
  const code = Array.from(content.matchAll(CODE), ([block]) => block.replace(TEXT_OR_COMMENT, (found) => (/^["']/.test(found) ? found : ""))).join("\n");
  const saves = savesIn(code), more = saves ? { saves } : {};
  if (TAG.test(page) || WHOLE_PAGE.test(code)) {
    const isWhole = WHOLE_PAGE.test(page) || WHOLE_PAGE.test(code);
    // Functions can hold pieces of a page, or a whole one, and then the file is a box of tools.
    if (symbols.length && (!isWhole || symbols.reduce((sum, s) => sum + s.lines, 0) * 2 > lines)) return undefined;
    // "header.php" begins with "<html>", and the end of the page is in "footer.php". With both in one file it's a page itself.
    const isAll = /<html\b/i.test(page) && /<\/html>/i.test(page);
    if ((isShown && !isAll) || !(isWhole || isLinked || brings || /\bget_header\s{0,9}\(/.test(code))) return { is: "part" };
    return { is: "page", ...(FORM.test(page) || FORM.test(code) ? { form: true } : {}), ...(isForLogin(path, content) ? { login: true } : {}), ...more };
  }
  if (symbols.length) return undefined;
  if (CONNECTS.test(code) && !ASKED.test(code)) return { is: "connection" };
  if ((LOGS_OUT.test(code) || CALLED_LOGOUT.test(path)) && !SENT.test(code) && !isShown) return { is: "exit" };
  if (isShown && !SENT.test(code) && NOT_LOGGED_IN.test(code) && SENDS_ON.test(code)) return { is: "guard" };
  if (ASKED.test(code) && !isShown) return { is: "answer", ...(SENT.test(code) ? { form: true } : {}), ...more };
  return isShown && brings > 1 && !ASKED.test(code) ? { is: "bundle" } : undefined;
}

/** The tables of the database that the code writes in: `INSERT INTO products (name) VALUES (…)`. */
function savesIn(code: string): OnTheWeb["saves"] {
  const found = CHANGES.map(([how, words]) => ({ how, tables: Array.from(code.matchAll(words), ([, table]) => table) })).filter(({ tables }) => tables.length);
  const tables = [...new Set(found.flatMap((f) => f.tables))].slice(0, 9);
  return tables.length ? { how: found.length === 1 ? found[0].how : "changes", tables } : undefined;
}

/**
 * The menu in "admin/includes/sidebar.php" can say "users.php" and mean "admin/users.php": a browser starts at the page
 * that it's looking at, and never sees that a part of it came from another folder.
 */
export class PartsOfPages {
  private shownBy = new Map<string, Set<string>>();
  private brings = new Map<string, number>();

  constructor(read: ReadFile[], resolver: Resolver) {
    for (const { source, language, refs } of read) {
      if (language !== "php") continue;
      const shows = new Set<string>();
      for (const spec of refs.imports) {
        const part = /\.(php\d?|phtml|inc|html?)\b/i.test(spec) ? resolver.resolve(language, spec, source.path) : null;
        if (part?.kind !== "file" || part.to === source.path) continue;
        this.shownBy.set(part.to, (this.shownBy.get(part.to) ?? new Set()).add(source.path));
        shows.add(part.to);
      }
      this.brings.set(source.path, shows.size);
    }
  }

  onTheWeb(file: RepoFile, content: string, isLinked: boolean): OnTheWeb | undefined {
    return jobOf(file, content, { isShown: this.shownBy.has(file.path), isLinked, brings: this.brings.get(file.path) ?? 0 });
  }

  /** Where to start for the addresses in this file: a page in each folder with pages that show it, those with the most pages first. */
  placesOf(path: string): string[] {
    if (!this.shownBy.has(path)) return [];
    const seen = new Set([path]), folders = new Map<string, { page: string; pages: number }>();
    for (const file of seen) {
      const pages = this.shownBy.get(file);
      if (pages) for (const one of pages) seen.add(one); // a Set also walks through what's added on the way
      else {
        const folder = dirOf(file), known = folders.get(folder);
        if (known) known.pages++;
        else folders.set(folder, { page: file, pages: 1 });
      }
      if (seen.size > 500) break;
    }
    return [...folders.values()].sort((a, b) => b.pages - a.pages).slice(0, 5).map(({ page }) => page);
  }
}
