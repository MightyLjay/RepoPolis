// What the start page downloads before anything else. "npm run size" says how big it is, after a build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

/** Every file that comes along with this one, through its imports. Types are gone after a build, and "import()" waits. */
function comesAlong(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file) || !/\.tsx?$/.test(file)) return seen;
  seen.add(file);
  for (const [, to] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s(?!type\s)(?:[^;"'()]*\sfrom\s)?["'](\.[^"']+)["']/gm)) comesAlong(join(dirname(file), to), seen);
  return seen;
}

const PROJECT_PAGE = ["lib/relevant.ts", "lib/local-answer.ts", "lib/purpose.ts", "lib/analyze.ts", "components/explorer.tsx"];
const filesFrom = (...start: string[]) => [...comesAlong(join(...start))].map((f) => f.replaceAll("\\", "/"));

test("the start page doesn't wait for code that only a project's page needs", () => {
  const files = filesFrom("app", "page.tsx");
  assert.ok(files.includes("lib/github-url.ts"), `the search for imports works: ${files.join(" ")}`);
  for (const later of PROJECT_PAGE) assert.ok(!files.includes(later), `${later} comes later`);
});

test("the form comes before the small city beside it, and before the code that reads a folder", () => {
  const files = filesFrom("app", "page.tsx");
  for (const later of ["components/demo-city.tsx", "lib/city/layout.ts", "lib/city/signs.ts", "lib/folder.ts", "lib/folders.ts"]) assert.ok(!files.includes(later), `${later} comes later`);

  const city = filesFrom("components", "demo-city.tsx");
  assert.ok(city.includes("lib/city/signs.ts"));
  for (const later of [...PROJECT_PAGE, "components/city/scene.tsx"]) assert.ok(!city.includes(later), `${later} isn't part of the small city`);
});
