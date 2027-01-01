import assert from "node:assert/strict";
import { test } from "node:test";
import { quickest } from "./helpers.ts";

/** Keeps the processor busy for this many milliseconds of its own time, however full the computer is. */
function work(ms: number): void {
  const before = process.cpuUsage(), started = performance.now();
  for (;;) {
    const { user, system } = process.cpuUsage(before);
    if ((user + system) / 1000 >= ms && performance.now() - started >= ms) return;
  }
}

test("a speed test forgives a try that was slow by accident, and not code that's always slow", () => {
  let tries = 0;
  assert.ok(quickest(100, () => () => { if (++tries < 3) work(150); }) < 100);
  assert.equal(tries, 3, "it stops at the first quick try");

  tries = 0;
  // The processor's own clock ticks every 16 ms on Windows, so 60 leaves room for one tick.
  assert.ok(quickest(20, () => () => { tries++; work(60); }) >= 20);
  assert.equal(tries, 8);
});

test("a try just under the limit counts as under it, and one just over doesn't", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  t.mock.method(process, "cpuUsage", () => ({ user: now * 1000, system: 0 }));
  const takes = (ms: number) => quickest(600, () => () => { now += ms; });
  assert.ok(takes(599.7) < 600);
  assert.ok(takes(600.2) >= 600);
});

test("every try of a speed test starts with something new", () => {
  const seen = new Set<object>();
  quickest(0, () => { const fresh = {}; return () => seen.add(fresh); });
  assert.equal(seen.size, 8);
});
