// Remembers results, so the same repo isn't analyzed twice and the free AI limit lasts longer.
// Always in memory. Also in Supabase when it's set up, so results survive a restart and are shared
// between servers.
import { gunzipSync, gzipSync } from "node:zlib";

const MOST = 300;
const MOST_MAPS = 24; // a map can be a few megabytes
const HOUR = 60 * 60 * 1000;

interface Memory {
  values: Map<string, { value: unknown; until: number }>;
  busy: Map<string, Promise<unknown>>;
}
// Next.js gives each API route its own copy of this file. globalThis is the one place they share.
const shared = globalThis as { repoAtlasCache?: Memory };
const memory = (shared.repoAtlasCache ??= { values: new Map(), busy: new Map() });

interface Options {
  /** How long to keep it in memory. Branch names move on, commits don't. */
  hours?: number;
  /** False keeps it out of Supabase. */
  store?: boolean;
}

/** Returns the remembered result for this key, or makes it. Two requests at once share the work. */
export async function cached<T>(key: string, make: () => Promise<T>, { hours = 24, store = true }: Options = {}): Promise<T> {
  const hit = memory.values.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  const running = memory.busy.get(key);
  if (running) return running as Promise<T>;

  const work = (async () => {
    let value = store ? ((await load(key)) as T | undefined) : undefined;
    if (value === undefined) {
      value = await make();
      if (store) await save(key, value);
    }
    remember(key, value, hours);
    return value;
  })();
  memory.busy.set(key, work);
  try {
    return await work;
  } finally {
    memory.busy.delete(key);
  }
}

export function remember(key: string, value: unknown, hours: number): void {
  memory.values.delete(key);
  memory.values.set(key, { value, until: Date.now() + hours * HOUR });
  // A Map keeps the order things were added in, so the first ones are the oldest.
  const maps = [...memory.values.keys()].filter((k) => k.startsWith("map:"));
  for (const old of maps.slice(0, Math.max(0, maps.length - MOST_MAPS))) memory.values.delete(old);
  while (memory.values.size > MOST) memory.values.delete(memory.values.keys().next().value!);
}

/** True when results are kept for good, which short tour links need. */
export const hasStore = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

// Supabase has a plain web address for every table, so this needs no extra package.
// If it's down, the site keeps working from memory.
async function table(query: string, init: RequestInit = {}): Promise<Response | null> {
  if (!hasStore()) return null;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL!.replace(/\/$/, "")}/rest/v1/results${query}`, {
      ...init,
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  } catch (err) {
    console.warn("Supabase didn't answer:", (err as Error).message);
    return null;
  }
}

export async function load(key: string): Promise<unknown> {
  const res = await table(`?key=eq.${encodeURIComponent(key)}&select=data`);
  const rows = res ? ((await res.json()) as { data: string }[]) : [];
  if (!rows[0]) return undefined;
  try {
    return JSON.parse(gunzipSync(Buffer.from(rows[0].data, "base64")).toString("utf8"));
  } catch {
    return undefined; // damaged, so make it again
  }
}

const LARGEST = 3_000_000; // after zipping. The free plan holds 500 MB in total.

export async function save(key: string, value: unknown): Promise<boolean> {
  if (!hasStore()) return false;
  const data = gzipSync(JSON.stringify(value)).toString("base64");
  if (data.length > LARGEST) return false;
  return !!(await table("", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ key, data }) }));
}
