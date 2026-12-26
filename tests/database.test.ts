// How the server talks to its database: how long it waits, and how much room maps may take. The database is
// pretended here, except for the SQL itself, which runs on a real Postgres inside the test.
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { load } from "../lib/server/cache.ts";

const SECOND = 1000, MINUTE = 60 * SECOND;
const realNow = Date.now, realFetch = globalThis.fetch, realTimeout = AbortSignal.timeout;
let ahead = 0;
/** How long each call was allowed to take, in seconds. */
let waits: number[] = [];
let answer: () => Promise<Response>;

beforeEach(() => {
  process.env.SUPABASE_URL = "https://database.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "pretend";
  ahead += 60 * MINUTE; // every test starts after a quiet hour
  waits = [];
  answer = async () => Response.json([]);
  const start = realNow();
  Date.now = () => start + ahead; // stands still, unless a test moves it
  mock.method(AbortSignal, "timeout", (ms: number) => (waits.push(ms / SECOND), realTimeout.call(AbortSignal, ms)));
  globalThis.fetch = () => answer();
});
afterEach(() => {
  Date.now = realNow;
  globalThis.fetch = realFetch;
  mock.restoreAll();
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

test("only the first call after a quiet spell may take 10 seconds, the others 5", async () => {
  await load("a");
  await load("b");
  ahead += 4 * MINUTE;
  await load("c");
  assert.deepEqual(waits, [10, 5, 5]);
  ahead += 6 * MINUTE;
  await load("d");
  await load("e");
  assert.deepEqual(waits.slice(3), [10, 5]);
});

test("a call that comes while the first one still waits doesn't give up before it", async () => {
  let wake = (_: Response) => {};
  answer = () => new Promise((done) => (wake = done));
  const first = load("a");
  ahead += 2 * SECOND;
  answer = async () => Response.json([]);
  await load("b");
  assert.deepEqual(waits, [10, 8]);
  wake(Response.json([]));
  await first;
  await load("c");
  assert.deepEqual(waits, [10, 8, 5]);
});

test("a database that's down doesn't make a visitor wait 10 seconds every minute", async (t) => {
  t.mock.method(console, "warn", () => {});
  answer = async () => { throw new Error("timeout"); };
  await load("a");
  await load("b"); // not asked at all: the server leaves it alone for a minute
  assert.deepEqual(waits, [10]);
  ahead += 61 * SECOND;
  await load("c");
  assert.deepEqual(waits, [10, 5]);
});
