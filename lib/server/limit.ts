// Stops one visitor from using up the free limits for everyone. Counted per server and in memory:
// simple, free, and enough for a site this size.
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const shared = globalThis as { repoAtlasVisits?: Map<string, number[]> };
const visits: Map<string, number[]> = (shared.repoAtlasVisits ??= new Map());

interface Limits {
  minute: number;
  day?: number;
  /** For all visitors together. */
  dayForAll?: number;
}

/** Counts this request. Returns what to tell the visitor when it's one too many, and then the request isn't counted. */
export function limited(request: Request, kind: string, { minute, day = Infinity, dayForAll = Infinity }: Limits): string | undefined {
  // Vercel puts the visitor's address first. Without that header everyone shares one count.
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (key: string) => (visits.get(key) ?? []).filter((at) => now - at < DAY);
  const mine = recent(`${kind}:${visitor}`);
  const everyones = dayForAll < Infinity ? recent(`${kind} for all`) : [];
  if (mine.filter((at) => now - at < MINUTE).length >= minute) return "That's a lot in a short time. Wait a minute, then try again.";
  if (mine.length >= day) return "That's a lot for one day. Come back tomorrow for more.";
  if (everyones.length >= dayForAll) return "This free site has reached its limit for today. Come back tomorrow for more.";

  const remember = (key: string, times: number[]) => {
    visits.delete(key); // so the visitor who was here last is at the end
    visits.set(key, [...times, now]);
  };
  remember(`${kind}:${visitor}`, mine);
  if (dayForAll < Infinity) remember(`${kind} for all`, everyones);
  if (visits.size > 5000) visits.delete(visits.keys().next().value!);
  return undefined;
}
