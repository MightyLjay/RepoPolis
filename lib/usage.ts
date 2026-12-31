// How many files use a file, and how many only link to it or ask it for something. A link isn't use: when a page
// changes, the pages with a link to it stay as they are.
import type { Edge, RepoMap } from "./types.ts";
import { count } from "./words.ts";

export interface Usage {
  uses: number;
  links: number;
  /** The files in the browser that send it a request, when it's code of a server. */
  asks?: number;
}
const NOTHING: Usage = { uses: 0, links: 0 };
const counted = new WeakMap<Edge[], Map<string, Usage>>();

/** For every file and folder that a road leads to. Counted once per map. */
export function usageOf({ edges }: Pick<RepoMap, "edges">): Map<string, Usage> {
  const made = counted.get(edges);
  if (made) return made;
  const usage = new Map<string, Usage>();
  for (const e of edges) {
    const now = usage.get(e.to) ?? { uses: 0, links: 0 };
    if (e.asks) now.asks = (now.asks ?? 0) + 1;
    else now[e.type === "link" ? "links" : "uses"]++;
    usage.set(e.to, now);
  }
  counted.set(edges, usage);
  return usage;
}

const some = (n: number, verb: string) => `${count(n, "other file")} ${n === 1 ? `${verb}s` : verb}`;

/** "3 other files use it, and 2 link to it." Empty when no road leads there. */
export function howUsed({ uses, links, asks = 0 }: Usage = NOTHING): string {
  const said: string[] = [];
  for (const [n, verb, rest] of [[uses, "use", "it"], [links, "link", "to it"], [asks, "ask", "it for something"]] as const) {
    if (n) said.push(said.length ? `${n.toLocaleString("en-US")} ${n === 1 ? `${verb}s` : verb} ${rest}` : `${some(n, verb)} ${rest}`);
  }
  const last = said.pop();
  return last ? `${said.length ? `${said.join(", ")}, and ${last}` : last}.` : "";
}

/** The same in a few words: "used by 3 files, linked from 2". */
export function howUsedShort({ uses, links, asks = 0 }: Usage = NOTHING): string {
  const said: string[] = [];
  for (const [n, how] of [[uses, "used by"], [links, "linked from"], [asks, "asked by"]] as const) if (n) said.push(`${how} ${said.length ? n.toLocaleString("en-US") : count(n, "file")}`);
  return said.join(", ") || "used by 0 files";
}
