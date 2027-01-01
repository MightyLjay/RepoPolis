// What GitHub does on every push. A test that isn't run there, or a run that gets cancelled, looks the same as a broken project.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
const runs = Array.from(workflow.matchAll(/^ +- run: (.+)$/gm), ([, command]) => command.trim());

test("GitHub runs every check, and each part of the browser tests once", () => {
  for (const command of ["npm run typecheck", "npm run lint", "npm test", "npm run selftest", "npm run build"]) assert.ok(runs.includes(command), command);
  const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
  for (const [, name] of runs.join("\n").matchAll(/npm run (\S+)/g)) assert.ok(scripts[name], name);

  // With "[1, 2, 4]" or "/5" a part would be left out, and nobody would see it.
  const parts = /^ +part: \[(.+)\]$/m.exec(workflow)![1].split(",").map(Number);
  assert.deepEqual(parts, parts.map((_, i) => i + 1));
  assert.ok(runs.includes("npx playwright test --shard=${{ matrix.part }}/${{ strategy.job-total }}"));
});

test("no part of the browser tests is too long for GitHub", () => {
  // Without a graphics card, 32 tests took five to seven minutes there. 76 in one go took more than 20, and that's where it stops.
  const folder = "tests/e2e/", count = readdirSync(folder).filter((name) => name.endsWith(".spec.ts")).reduce((n, name) => n + readFileSync(folder + name, "utf8").match(/^\s*test\(/gm)!.length, 0);
  const parts = /^ +part: \[(.+)\]$/m.exec(workflow)![1].split(",").length;
  assert.ok(count / parts <= 40, `${count} tests in ${parts} parts: add a part in .github/workflows/ci.yml`);
});

test("the checks can only read the project, and know no secrets", () => {
  assert.match(workflow, /^permissions:\n {2}contents: read$/m);
  assert.doesNotMatch(workflow, /secrets\.|write\b/);
});
