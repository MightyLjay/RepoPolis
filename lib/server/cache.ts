// Remembers results, so the same repo isn't analyzed twice and the free AI limit lasts longer.
// Always in memory. Also in Supabase when it's set up, so results survive a restart and are shared
// between servers.
import { gunzipSync, gzipSync } from "node:zlib";
import { Problem } from "../problem.ts";
import { TooMany } from "./limit.ts";

const MOST = 300;
const MOST_MAPS = 24; // a map can be a few megabytes
// Where a branch is now. Small, but anyone can ask about made-up short commit numbers, 300 a minute.
// Without a limit of their own they'd push every map and answer out of memory.
const MOST_TIPS = 100;
// Files read for the AI, a few at a time, limited by what each visitor may ask. Still kept apart, for the same reason.
const MOST_FILES = 100;
const HOUR = 60 * 60 * 1000;

interface Memory {
  /** `saved` is true when the value is in Supabase too. */
  values: Map<string, { value: unknown; until: number; saved?: boolean }>;
  busy: Map<string, Promise<{ value: unknown; saved: boolean }>>;
}
// Next.js gives each API route its own copy of this file. globalThis is the one place they share.
const shared = globalThis as { repoPolisCache?: Memory };
const memory = (shared.repoPolisCache ??= { values: new Map(), busy: new Map() });

interface Options<T> {
  /** How long to keep it in memory. */
  hours?: number;
  /** Whether to keep it in Supabase too. Can depend on how the result turned out. */
  store?: boolean | ((value: T) => boolean);
}

/** Thrown by shared work whose visitor left before it began. Anyone else waiting for the same work starts it again. */
export class LeftEarly extends Problem {
  // Checked by name, because another route can have its own copy of this file.
  override readonly name = "LeftEarly";
  constructor() {
    super("The visitor left before this was ready.", 499); // nobody is there to read it
  }
}

/** Returns the remembered result for this key, or makes it. Two requests at once share the work. */
export async function cached<T>(key: string, make: () => Promise<T>, options: Options<T> = {}): Promise<T> {
  return (await cachedAndSaved(key, make, options)).value;
}

/** The same, and whether the result is in Supabase too, where it outlasts this server. */
export async function cachedAndSaved<T>(key: string, make: () => Promise<T>, options: Options<T> = {}): Promise<{ value: T; saved: boolean }> {
  const { hours = 24, store = true } = options;
  const hit = memory.values.get(key);
  if (hit && hit.until > Date.now()) {
    memory.values.delete(key); // and back in at the end, so what's used often isn't thrown out first
    memory.values.set(key, hit);
    return { value: hit.value as T, saved: !!hit.saved };
  }
  const running = memory.busy.get(key) as Promise<{ value: T; saved: boolean }> | undefined;
  if (running) {
    return running.catch((err) => {
      // The one who started it had reached their limit, or left. That says nothing about this visitor.
      if (err instanceof TooMany || (err as Error)?.name === "LeftEarly") return cachedAndSaved(key, make, options);
      throw err;
    });
  }

  const work = (async () => {
    let value = store ? ((await load(key)) as T | undefined) : undefined;
    let saved = value !== undefined;
    if (value === undefined) {
      value = await make();
      if (typeof store === "function" ? store(value) : store) saved = await save(key, value);
    }
    remember(key, value, hours, saved);
    return { value, saved };
  })();
  memory.busy.set(key, work);
  try {
    return await work;
  } finally {
    memory.busy.delete(key);
  }
}

export function remember(key: string, value: unknown, hours: number, saved = false): void {
  memory.values.delete(key);
  memory.values.set(key, { value, until: Date.now() + hours * HOUR, saved });
  // A Map keeps its order, so the first ones haven't been used for the longest time.
  for (const [kinds, most] of [[["map:", "branch:"], MOST_MAPS], [["tip:"], MOST_TIPS], [["file:"], MOST_FILES]] as const) {
    const keys = [...memory.values.keys()].filter((k) => kinds.some((kind) => k.startsWith(kind)));
    for (const old of keys.slice(0, Math.max(0, keys.length - most))) memory.values.delete(old);
  }
  while (memory.values.size > MOST) memory.values.delete(memory.values.keys().next().value!);
}

/** True when results are kept for good, which short tour links need. */
export const hasStore = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

/**
 * New secret keys (sb_secret_...) go in `apikey` only: Supabase reads a Bearer token as a signed login
 * token (a JWT) and refuses them there. Old service_role keys are JWTs and go in both.
 */
export const supabaseHeaders = (key: string): Record<string, string> => (key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key });

const REST = 60 * 1000;
let restUntil = 0;

// Supabase has a plain web address for every table, so this needs no extra package.
// If it's down, the site keeps working from memory, and only tries it again after a minute:
// otherwise every visitor would wait for a database that doesn't answer.
async function table(query: string, init: RequestInit = {}): Promise<unknown[] | null> {
  if (!hasStore() || Date.now() < restUntil) return null;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL!.replace(/\/$/, "")}/rest/v1/results${query}`, {
      ...init,
      headers: { ...supabaseHeaders(key), "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`);
    const rows = text ? JSON.parse(text) : [];
    if (!Array.isArray(rows)) throw new Error("that wasn't a list of rows");
    return rows;
  } catch (err) {
    restUntil = Date.now() + REST;
    console.warn("Supabase didn't answer:", (err as Error).message);
    return null;
  }
}

export async function load(key: string): Promise<unknown> {
  const rows = (await table(`?key=eq.${encodeURIComponent(key)}&select=data`)) as { data: string }[] | null;
  if (!rows?.[0]) return undefined;
  try {
    return JSON.parse(gunzipSync(Buffer.from(rows[0].data, "base64"), { maxOutputLength: 100_000_000 }).toString("utf8"));
  } catch {
    return undefined; // damaged, so make it again
  }
}

const LARGEST = 3_000_000; // after zipping. The free plan holds 500 MB in total.
const MAP_DAYS = 30;

/** Maps take the most room and can always be made again, so old ones go. Answers stay, because people share links to them. */
async function clearOldMaps(): Promise<void> {
  const before = new Date(Date.now() - MAP_DAYS * 24 * HOUR).toISOString();
  await table(`?key=like.map:*&created_at=lt.${before}`, { method: "DELETE" });
}

export async function save(key: string, value: unknown): Promise<boolean> {
  if (!hasStore()) return false;
  const data = gzipSync(JSON.stringify(value)).toString("base64");
  if (data.length > LARGEST) return false;
  const saved = !!(await table("", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ key, data }) }));
  if (saved && Math.random() < 0.05) await clearOldMaps(); // now and then is enough
  return saved;
}
