// Remembers results, so the same repo isn't analyzed twice and the free AI limit lasts longer.
// Always in memory. Also in Supabase when it's set up, so results survive a restart and are shared
// between servers.
import { gunzipSync, gzipSync } from "node:zlib";
import { isProblem, Problem } from "../problem.ts";

const MOST = 300;
const MOST_MAPS = 24; // a map can be a few megabytes
// Where a branch is now, and why a commit has no map. Small, but anyone can ask about made-up short commit numbers, 300 a minute.
// Without a limit of their own they'd push every map and answer out of memory.
const MOST_TIPS = 100;
// Files read for the AI, a few at a time, limited by what each visitor may ask. Still kept apart, for the same reason.
const MOST_FILES = 100;
const HOUR = 60 * 60 * 1000;

interface Memory {
  /** `saved` is true when the value is in Supabase too. */
  values: Map<string, { value: unknown; until: number; saved?: boolean }>;
  busy: Map<string, Shared>;
}

/** Work that several visitors can wait for at once. */
interface Shared {
  work: Promise<{ value: unknown; saved: boolean }>;
  /** Counts one more visitor waiting for it. */
  join: (leaving?: AbortSignal) => void;
}
// Next.js gives each API route its own copy of this file. globalThis is the one place they share.
const shared = globalThis as { repoPolisCache?: Memory };
const memory = (shared.repoPolisCache ??= { values: new Map(), busy: new Map() });

interface Options<T> {
  /** How long to keep it in memory. */
  hours?: number;
  /** Whether to keep it in Supabase too. Can depend on how the result turned out, and then one kept there before has to pass too. */
  store?: boolean | ((value: T) => boolean);
  /** The visitor's request. Without one, the work never stops for anyone leaving. */
  leaving?: AbortSignal;
}

/** `gone` ends when everyone waiting for the work has left. */
type Make<T> = (gone: AbortSignal) => Promise<T>;

/** Thrown by shared work when everyone waiting for it left before it began, or to a visitor who left. */
export class LeftEarly extends Problem {
  // Checked by name, because another route can have its own copy of this file.
  override readonly name = "LeftEarly";
  constructor() {
    super("The visitor left before this was ready.", 499); // nobody is there to read it
  }
}

/** Ends with LeftEarly when the visitor leaves, so their request stops waiting even when the work goes on for others. */
function untilLeft<T>(work: Promise<T>, leaving?: AbortSignal): Promise<T> {
  if (!leaving) return work;
  const left = new Promise<never>((_, stop) => {
    if (leaving.aborted) stop(new LeftEarly());
    else leaving.addEventListener("abort", () => stop(new LeftEarly()), { once: true });
  });
  return Promise.race([work, left]);
}

/** Returns the remembered result for this key, or makes it. Two requests at once share the work. */
export async function cached<T>(key: string, make: Make<T>, options: Options<T> = {}): Promise<T> {
  return (await cachedAndSaved(key, make, options)).value;
}

/** The same, and whether the result is in Supabase too, where it outlasts this server. */
export async function cachedAndSaved<T>(key: string, make: Make<T>, options: Options<T> = {}): Promise<{ value: T; saved: boolean }> {
  const { hours = 24, store = true, leaving } = options;
  const hit = memory.values.get(key);
  if (hit && hit.until > Date.now()) {
    memory.values.delete(key); // and back in at the end, so what's used often isn't thrown out first
    memory.values.set(key, hit);
    return { value: hit.value as T, saved: !!hit.saved };
  }
  const running = memory.busy.get(key);
  if (running) {
    running.join(leaving);
    return untilLeft(running.work as Promise<{ value: T; saved: boolean }>, leaving).catch((err) => {
      if (leaving?.aborted) throw err; // this visitor left
      // The one who started it had reached their limit (429, from limit.ts), or everyone before this visitor left.
      // Not checked with instanceof: the error can come from another route's copy of these files.
      if ((isProblem(err) && err.status === 429) || (err as Error)?.name === "LeftEarly") return cachedAndSaved(key, make, options);
      throw err;
    });
  }

  // The work goes on while anyone waits for it, so whoever is left keeps its place in the line of maps.
  const allGone = new AbortController();
  let waiting = 0;
  const join = (signal?: AbortSignal) => {
    if (!signal) return void (waiting = Infinity);
    waiting++;
    const leave = () => --waiting === 0 && allGone.abort();
    if (signal.aborted) leave();
    else signal.addEventListener("abort", leave, { once: true });
  };
  join(leaving);

  const shared: Shared = {
    join,
    work: (async () => {
      let value = store ? ((await load(key)) as T | undefined) : undefined;
      if (value !== undefined && typeof store === "function" && !store(value)) value = undefined;
      let saved = value !== undefined;
      if (value === undefined) {
        value = await make(allGone.signal);
        if (typeof store === "function" ? store(value) : store) saved = await save(key, value);
      }
      remember(key, value, hours, saved);
      return { value, saved };
    })().finally(() => {
      // Gone as soon as the work ends, and before anyone waiting for it hears, so a retry starts it afresh.
      if (memory.busy.get(key) === shared) memory.busy.delete(key);
    }),
  };
  memory.busy.set(key, shared);
  return untilLeft(shared.work as Promise<{ value: T; saved: boolean }>, leaving);
}

export function remember(key: string, value: unknown, hours: number, saved = false): void {
  memory.values.delete(key);
  memory.values.set(key, { value, until: Date.now() + hours * HOUR, saved });
  // A Map keeps its order, so the first ones haven't been used for the longest time.
  for (const [kinds, most] of [[["map:", "branch:"], MOST_MAPS], [["tip:", "refused:"], MOST_TIPS], [["file:"], MOST_FILES]] as const) {
    const keys = [...memory.values.keys()].filter((k) => kinds.some((kind) => k.startsWith(kind)));
    for (const old of keys.slice(0, Math.max(0, keys.length - most))) memory.values.delete(old);
  }
  while (memory.values.size > MOST) memory.values.delete(memory.values.keys().next().value!);
}

/** What memory holds under this key, while it's still good. */
export function recall(key: string): unknown {
  const hit = memory.values.get(key);
  return hit && hit.until > Date.now() ? hit.value : undefined;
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

const WAIT = 5000;
// After a quiet spell the free plan's database can take longer than that to answer. Once it's awake it's quick,
// so only the first call gets more time, and any others that come before it has answered.
const FIRST_WAIT = 10_000;
const QUIET = 5 * 60 * 1000;
let lastAsked = 0;
let awakeBy = 0;

function patience(): number {
  const now = Date.now();
  if (now - lastAsked > QUIET) awakeBy = now + FIRST_WAIT;
  lastAsked = now;
  return Math.max(WAIT, awakeBy - now);
}

// Supabase has a plain web address for every table and function, so this needs no extra package.
// If it's down, the site keeps working from memory, and only tries it again after a minute:
// otherwise every visitor would wait for a database that doesn't answer.
async function supabase(path: string, init: RequestInit = {}, onFail = () => void (restUntil = Date.now() + REST)): Promise<unknown[] | null> {
  if (!hasStore() || Date.now() < restUntil) return null;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL!.replace(/\/$/, "")}/rest/v1/${path}`, {
      ...init,
      headers: { ...supabaseHeaders(key), "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(patience()),
      cache: "no-store",
    });
    const text = await res.text();
    if (res.status === 404 && path.startsWith("rpc/")) {
      // The database works, it's only older than this code. Everything else can still be saved.
      console.warn(`The database has no ${path.slice(4)} yet. Run supabase/schema.sql in it again.`);
      return null;
    }
    if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`);
    const rows = text ? JSON.parse(text) : [];
    if (!Array.isArray(rows)) throw new Error("that wasn't a list of rows");
    awakeBy = 0;
    return rows;
  } catch (err) {
    awakeBy = 0;
    onFail();
    console.warn("Supabase didn't answer:", (err as Error).message);
    return null;
  }
}

export async function load(key: string): Promise<unknown> {
  const rows = (await supabase(`results?key=eq.${encodeURIComponent(key)}&select=data`)) as { data: string }[] | null;
  if (!rows?.[0]) return undefined;
  try {
    return JSON.parse(gunzipSync(Buffer.from(rows[0].data, "base64"), { maxOutputLength: 100_000_000 }).toString("utf8"));
  } catch {
    return undefined; // damaged, so make it again
  }
}

const LARGEST = 3_000_000; // after zipping. The free plan holds 500 MB in total.
const MAP_DAYS = 30;
/** All saved maps together, in bytes. The rest of the 500 MB is for answers, which stay. */
const MAP_SPACE = 300_000_000;

let tidyAgain = 0;

/**
 * Maps take the most room and can always be made again, so old ones go. Answers stay, because people share links to
 * them. When this fails, only this waits a minute: the database may be fine for everything else.
 */
async function tidy(path: string, init: RequestInit): Promise<void> {
  if (Date.now() >= tidyAgain) await supabase(path, init, () => void (tidyAgain = Date.now() + REST));
}
const keepMapsUnder = (most: number) => tidy("rpc/clear_old_maps", { method: "POST", body: JSON.stringify({ most }) });
const clearMapsBefore = (day: Date) => tidy(`results?key=like.map:*&created_at=lt.${day.toISOString()}`, { method: "DELETE" });

export async function save(key: string, value: unknown): Promise<boolean> {
  if (!hasStore()) return false;
  const data = gzipSync(JSON.stringify(value)).toString("base64");
  if (data.length > LARGEST) return false;
  const saved = !!(await supabase("results", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ key, data }) }));
  if (saved && key.startsWith("map:")) await keepMapsUnder(MAP_SPACE);
  if (saved && Math.random() < 0.05) await clearMapsBefore(new Date(Date.now() - MAP_DAYS * 24 * HOUR)); // now and then is enough
  return saved;
}
