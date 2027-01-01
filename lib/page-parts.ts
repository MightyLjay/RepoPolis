// The parts of a web page in plain words: "form#pay" is a form called "pay". The names themselves come from `pagePartName`.
import { wordsOf } from "./purpose.ts";
import type { CodeSymbol } from "./types.ts";

const WHAT: Record<string, string> = { header: "header", nav: "menu", main: "main part", section: "section", article: "article", aside: "side part", footer: "footer", form: "form", dialog: "window" };
/** <div id="nav"> is how people wrote a menu before there was a <nav>. */
const BY_ID: [RegExp, string][] = [[/^(main[-_]?|top[-_]?|site[-_]?)?(nav|menu|navbar|navigation)$/i, "menu"], [/^(page[-_]?|site[-_]?|main[-_]?)?header$/i, "header"], [/^(page[-_]?|site[-_]?|main[-_]?)?footer$/i, "footer"]];
/** In "login-form" and "main-content" these words don't say which form or which part it is. */
const SAYS_NOTHING = /^(the|my|main|page|site|content|contents|wrapper|container|section|area|box|block|div|id|header|nav|navbar|menu|article|aside|footer|form|dialog|modal)\d{0,3}$/i;

interface Part {
  what: string;
  /** 'called "pay"', or where a form goes. Nothing when the page doesn't say more than "a form". */
  more?: string;
  /** It only holds the rest of the page together. */
  around: boolean;
}

function read(name: string): Part {
  const [, tag, sign, rest] = /^(\w{1,20})(?:(#|\.| )(.*))?$/s.exec(name) ?? [, "", "", ""];
  const what = WHAT[tag] ?? "part", called = (text: string) => ({ what: tag === "main" ? "part" : what, more: `called "${text}"`, around: false });
  if (sign === " " && rest.startsWith('"')) {
    const label = rest.slice(1, -1).replaceAll('"', "'");
    return called(label.length < 40 ? label : `${label.replace(/\s\S*$/, "")}…`); // it was cut off there
  }
  if (sign === " ") return { what, more: `that goes to ${rest}`, around: false };
  if (sign === "#" && /^[\p{L}\p{N}_:.-]+$/u.test(rest)) {
    const known = tag === "div" && BY_ID.find(([id]) => id.test(rest));
    if (known) return { what: known[1], around: false };
    const words = wordsOf(rest).split(" "), left = words.filter((word) => !SAYS_NOTHING.test(word));
    if (left.length) return called((what === "part" ? words : left).join(" "));
    if (what === "part") return { ...called(words.join(" ")), around: true };
  }
  return { what, around: tag === "main" || tag === "div" };
}

const one = ({ what, more }: Part) => `${what === "main part" ? "the" : /^a/.test(what) ? "an" : "a"} ${what}${more ? ` ${more}` : ""}`;
/** A form or a menu says more than a part that only has a name in the code. */
const telling = ({ what, more }: Part) => (more && what !== "part" ? 4 : /^(form|menu)$/.test(what) ? 3 : what === "main part" ? 2 : more ? 1 : 0);

/** 'the form called "pay"' */
export const thePart = (name: string): string => one(read(name)).replace(/^an? /, "the ");

/** 'It shows a menu, 2 forms and a section called "Our team".' The parts that say the most come first, after the ones someone asked about. */
export function whatItShows(parts: CodeSymbol[], asked: CodeSymbol[] = []): string {
  const known = parts.map((part) => ({ ...read(part.name), asked: asked.includes(part) }));
  const inside = known.some((p) => !p.around) ? known.filter((p) => !p.around || p.asked) : known;
  const sorted = inside.sort((a, b) => Number(b.asked) - Number(a.asked) || telling(b) - telling(a));
  const said = new Map<string, { part: Part; times: number }>();
  for (const part of sorted) {
    const found = said.get(one(part));
    if (!found) said.set(one(part), { part, times: 1 });
    else if (!part.more) found.times++;
  }
  const all = [...said].map(([text, { part, times }]) => (times > 1 ? `${times} ${part.what}s` : text));
  if (all.length === 1 && all[0] === "the main part") return "It shows the main part of the page.";
  if (all.length > 3) return `It shows ${parts.length} parts, such as ${all[0]} and ${all[1]}.`;
  return `It shows ${all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0]}.`;
}
