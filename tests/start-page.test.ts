// What the start page downloads before anything else. "npm run size" says how big it is, after a build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

/** Every file that comes along with this one, through its imports. Types are gone after a build, and "import()" waits. */
function comesAlong(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file) || !/\.tsx?$/.test(file)) return seen;
  seen.add(file);
  for (const [, to] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s(?!type\s)[^;]*?["'](\.[^"']+)["'];?/gm)) comesAlong(join(dirname(file), to), seen);
  return seen;
}

test("the start page doesn't wait for code that only a project's page needs", () => {
  const files = [...comesAlong(join("app", "page.tsx"))].map((f) => f.replaceAll("\\", "/"));
  assert.ok(files.includes("lib/city/signs.ts"), "the search for imports works");
  for (const later of ["lib/relevant.ts", "lib/local-answer.ts", "lib/purpose.ts", "lib/analyze.ts", "components/explorer.tsx"]) assert.ok(!files.includes(later), `${later} comes later`);
});
