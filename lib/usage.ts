// How many files use a file, and how many only link to it. A link isn't use: when a page changes, the pages with a
// link to it stay as they are.
import type { Edge, RepoMap } from "./types.ts";
import { count } from "./words.ts";

export interface Usage {
  uses: number;
  links: number;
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
    now[e.type === "link" ? "links" : "uses"]++;
    usage.set(e.to, now);
  }
  counted.set(edges, usage);
  return usage;
}

const some = (n: number, verb: string) => `${count(n, "other file")} ${n === 1 ? `${verb}s` : verb}`;

/** "3 other files use it, and 2 link to it." Empty when no road leads there. */
export function howUsed({ uses, links }: Usage = NOTHING): string {
  if (uses && links) return `${some(uses, "use")} it, and ${links.toLocaleString("en-US")} ${links === 1 ? "links" : "link"} to it.`;
  return uses ? `${some(uses, "use")} it.` : links ? `${some(links, "link")} to it.` : "";
}

/** The same in a few words: "used by 3 files, linked from 2". */
export function howUsedShort({ uses, links }: Usage = NOTHING): string {
  if (!links) return `used by ${count(uses, "file")}`;
  return uses ? `used by ${count(uses, "file")}, linked from ${links.toLocaleString("en-US")}` : `linked from ${count(links, "file")}`;
}
