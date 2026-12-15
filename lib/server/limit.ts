// Stops one visitor from using up the free limits for everyone. Counted per server and in memory:
// simple, free, and enough for a site this size.
const MINUTE = 60 * 1000;
const shared = globalThis as { repoAtlasVisits?: Map<string, number[]> };
const visits: Map<string, number[]> = (shared.repoAtlasVisits ??= new Map());

/** Counts this request, and returns true when the visitor made too many of this kind in the last minute. */
export function tooMany(request: Request, kind: string, perMinute: number): boolean {
  // Vercel puts the visitor's address first. Without that header everyone shares one count.
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const key = `${kind}:${visitor}`;
  const recent = (visits.get(key) ?? []).filter((at) => Date.now() - at < MINUTE);
  if (recent.length >= perMinute) return true;
  recent.push(Date.now());
  visits.delete(key);
  visits.set(key, recent);
  if (visits.size > 5000) visits.delete(visits.keys().next().value!);
  return false;
}
