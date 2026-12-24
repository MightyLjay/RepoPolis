// Stops one visitor from using up the free limits for everyone. Counted per server and in memory:
// simple, free, and enough for a site this size.
import { Problem } from "../problem.ts";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const shared = globalThis as { repoPolisVisits?: Map<string, number[]> };
const visits: Map<string, number[]> = (shared.repoPolisVisits ??= new Map());

interface Limits {
  minute: number;
  day?: number;
  /** For all visitors together. */
  dayForAll?: number;
}

/**
 * For every request, also when the result is already there. Looking something up costs next to nothing, and
 * a whole class can share one internet address. What does cost something is counted again, with `charge`.
 */
export const LOOKUPS: Limits = { minute: 300, day: 6000 };

/** Making a new map, whichever page asks for it. */
export const MAPS: Limits = { minute: 30, day: 600 };

/** Thrown when a visitor asks for too much. The message is for that visitor. */
export class TooMany extends Problem {
  constructor(message: string) {
    super(message, 429);
  }
}

/** Counts something that costs us, right before it's done: making a map, or asking the AI. */
export function charge(request: Request, kind: string, limits: Limits): void {
  const wait = limited(request, kind, limits);
  if (wait) throw new TooMany(wait);
}

/**
 * Counts this request. Returns what to tell the visitor when it's one too many, and then the request isn't counted.
 * With `count` false it only looks, for work that may turn out to cost nothing.
 */
export function limited(request: Request, kind: string, { minute, day = Infinity, dayForAll = Infinity }: Limits, count = true): string | undefined {
  // Vercel puts the visitor's address first. Without that header everyone shares one count.
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (key: string) => (visits.get(key) ?? []).filter((at) => now - at < DAY);
  const mine = recent(`${kind}:${visitor}`);
  const everyones = dayForAll < Infinity ? recent(`${kind} for all`) : [];
  if (mine.filter((at) => now - at < MINUTE).length >= minute) return "That's a lot in a short time. Wait a minute, then try again.";
  if (mine.length >= day) return "That's a lot for one day. Come back tomorrow for more.";
  if (everyones.length >= dayForAll) return "This free site has reached its limit for today. Come back tomorrow for more.";
  if (!count) return undefined;

  const remember = (key: string, times: number[]) => {
    visits.delete(key); // so the visitor who was here last is at the end
    visits.set(key, [...times, now]);
  };
  remember(`${kind}:${visitor}`, mine);
  if (dayForAll < Infinity) remember(`${kind} for all`, everyones);
  if (visits.size > 5000) visits.delete(visits.keys().next().value!);
  return undefined;
}
