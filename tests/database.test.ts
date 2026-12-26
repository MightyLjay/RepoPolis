// How the server talks to its database: how long it waits, and how much room maps may take. The database is
// pretended here, except for the SQL itself, which runs on a real Postgres inside the test.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, mock, test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { load, save } from "../lib/server/cache.ts";

const SECOND = 1000, MINUTE = 60 * SECOND;
const realNow = Date.now, realFetch = globalThis.fetch, realTimeout = AbortSignal.timeout;
let ahead = 0;
/** How long each call was allowed to take, in seconds. */
let waits: number[] = [];
let answer: (path: string, body: string, method?: string) => Promise<Response>;

beforeEach(() => {
  process.env.SUPABASE_URL = "https://database.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "pretend";
  ahead += 60 * MINUTE; // every test starts after a quiet hour
  waits = [];
  answer = async () => Response.json([]);
  const start = realNow();
  Date.now = () => start + ahead; // stands still, unless a test moves it
  mock.method(AbortSignal, "timeout", (ms: number) => (waits.push(ms / SECOND), realTimeout.call(AbortSignal, ms)));
  mock.method(Math, "random", () => 1); // one save in 20 also looks for maps older than 30 days, but not here
  globalThis.fetch = (input, init) => answer(new URL(String(input)).pathname, String(init?.body), init?.method);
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
  let wake: (response: Response) => void = () => {};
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

// --- Room for maps ---

test("saving a map keeps all maps together under 300 MB, and saving an answer clears nothing", async () => {
  const calls: string[] = [];
  answer = async (path, body) => {
    calls.push(path === "/rest/v1/results" ? `save ${JSON.parse(body).key}` : `${path} ${body}`);
    return path === "/rest/v1/results" ? new Response(null, { status: 201 }) : Response.json(["map:6:old/one@1"]);
  };
  assert.equal(await save("ask:2:corner/shop@1:ab", { text: "yes" }), true);
  assert.equal(await save("map:6:corner/shop@1", { files: [] }), true);
  assert.deepEqual(calls, ["save ask:2:corner/shop@1:ab", "save map:6:corner/shop@1", '/rest/v1/rpc/clear_old_maps {"most":300000000}']);
});

test("a database that hasn't got the new function yet still saves everything", async (t) => {
  const warnings: string[] = [];
  t.mock.method(console, "warn", (text: string) => warnings.push(text));
  let saved = 0;
  // What Supabase says when a function isn't there.
  answer = async (path) => path === "/rest/v1/results" ? (saved++, new Response(null, { status: 201 })) : Response.json({ code: "PGRST202", message: "Could not find the function" }, { status: 404 });
  assert.equal(await save("map:6:corner/shop@1", {}), true);
  assert.equal(await save("map:6:corner/shop@2", {}), true, "the database must not be left alone for a minute because of this");
  assert.equal(saved, 2);
  assert.match(warnings.join(), /supabase\/schema\.sql/);
});

test("a cleanup that fails or hangs doesn't keep the server from its working database", async (t) => {
  t.mock.method(console, "warn", () => {});
  for (const broken of [async () => new Response("no", { status: 500 }), async () => { throw new Error("timeout"); }]) {
    ahead += 60 * MINUTE;
    let cleanups = 0, saved = 0;
    answer = async (path) => path === "/rest/v1/results" ? (saved++, new Response(null, { status: 201 })) : (cleanups++, broken());
    assert.equal(await save("map:6:corner/shop@1", {}), true);
    assert.equal(await save("ask:2:corner/shop@1:ab", {}), true, "an answer right after it is still saved");
    assert.equal(await save("map:6:corner/shop@2", {}), true);
    assert.deepEqual([saved, cleanups], [3, 1], "the cleanup itself is left alone for a minute, so nobody waits for it again");
    ahead += 61 * SECOND;
    await save("map:6:corner/shop@3", {});
    assert.equal(cleanups, 2);
  }
});

test("looking for maps older than 30 days can fail without harm too", async (t) => {
  t.mock.method(console, "warn", () => {});
  t.mock.method(Math, "random", () => 0); // its turn at every save
  answer = async (_, __, method) => method === "DELETE" ? new Response("no", { status: 500 }) : new Response(null, { status: 201 });
  assert.equal(await save("ask:2:corner/shop@1:ab", {}), true);
  assert.equal(await save("ask:2:corner/shop@1:cd", {}), true);
});

/** A real Postgres with our schema, set up the way Supabase does it. */
async function realDatabase(t: TestContext): Promise<PGlite> {
  const db = new PGlite();
  t.after(() => db.close()); // an open one would keep the tests from ending
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  const schema = await readFile(new URL("../supabase/schema.sql", import.meta.url), "utf8");
  await db.exec(schema);
  await db.exec(schema); // running it again, for example to get something new, breaks nothing
  return db;
}

test("the SQL removes the oldest maps first, only as many as needed, and never an answer", async (t) => {
  const db = await realDatabase(t);
  // Letters that hardly repeat, like a real zipped map. Postgres would squeeze a repeated one to nothing.
  const add = (key: string, kilobytes: number, daysAgo: number) =>
    db.query("insert into results (key, data, created_at) select $1, string_agg(md5(random()::text), ''), now() - make_interval(days => $3) from generate_series(1, $2 * 32)", [key, kilobytes, daysAgo]);
  await add("ask:2:corner/shop@1:ab", 100, 90);
  await add("map:6:old/one@1", 40, 20);
  await add("map:6:old/two@1", 40, 10);
  await add("map:6:new/big@1", 50, 2);
  await add("map:6:new/small@1", 5, 1);
  const keys = async () => (await db.query<{ key: string }>("select key from results order by created_at")).rows.map((r) => r.key);

  await db.exec("set role service_role");
  const clear = (kilobytes: number) => db.query<{ clear_old_maps: string }>("select * from clear_old_maps($1)", [kilobytes * 1024]).then((r) => r.rows.map((row) => row.clear_old_maps));
  assert.deepEqual(await clear(200), [], "there's room for all of them");
  assert.deepEqual(await clear(100), ["map:6:old/one@1"]);
  assert.deepEqual(await keys(), ["ask:2:corner/shop@1:ab", "map:6:old/two@1", "map:6:new/big@1", "map:6:new/small@1"]);
  assert.deepEqual((await clear(10)).sort(), ["map:6:new/big@1", "map:6:old/two@1"]);
  assert.deepEqual(await keys(), ["ask:2:corner/shop@1:ab", "map:6:new/small@1"]);
});

test("only our server may clear maps or read the table, never a browser", async (t) => {
  const db = await realDatabase(t);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    await assert.rejects(db.query("select * from clear_old_maps(0)"), /permission denied for function/);
    await assert.rejects(db.query("select * from results"), /permission denied for table/);
    await db.exec("reset role");
  }
});
