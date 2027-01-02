import assert from "node:assert/strict";
import { test } from "node:test";
import { isForATool } from "../lib/files.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { openingWords } from "../lib/opening.ts";
import { mapOf } from "./helpers.ts";

const lines = (n: number) => Array.from({ length: n }, (_, i) => `    value_${i} = ${i}`).join("\n");
const stopsOf = async (files: Record<string, string>) => Object.fromEntries(highlightsTour(await mapOf(files)).stops.map((s) => [s.title, s.path]));

const SHOP = {
  "README.md": "# A shop\n\nKeeps track of what's in stock.\n",
  "backend/app.py": "from backend.stock import count_stock\nfrom backend.sales import sell\n\ndef main():\n    return count_stock(), sell()\n",
  "backend/stock.py": `def count_stock():\n${lines(30)}\n    return 1\n`,
  "backend/sales.py": "from backend.stock import count_stock\n\ndef sell():\n    return count_stock()\n",
  "backend/tests/test_stock.py": "from backend.stock import count_stock\n\ndef test_count():\n    assert count_stock() == 1\n",
};
const TOOL = {
  ".agents/tools/design/scripts/core.py": `def search_styles():\n${lines(200)}\n    return 1\n`,
  ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`.agents/tools/design/scripts/part${i}.py`, `from core import search_styles\n\ndef part_${i}():\n    return search_styles()\n`])),
  ".agents/tools/design/scripts/tests/test_core.py": `from core import search_styles\n\ndef test_search():\n${lines(90)}\n    assert search_styles()\n`,
  ".yarn/releases/helper.js": `export function unpackStock() {\n${"  work();\n".repeat(300)}}\n`,
};

test("what a coding assistant or a package manager keeps in a project isn't the project's own code", async () => {
  const alone = await stopsOf(SHOP), together = await stopsOf({ ...SHOP, ...TOOL });
  assert.deepEqual(together, alone);
  assert.equal(together["The power station"], "backend/stock.py");
  assert.equal(together["The inspector"], "backend/tests/test_stock.py");
  const map = await mapOf({ ...SHOP, ...TOOL }), asked = (question: string) => answerBySearch(map, question).stops.map((s) => s.path);
  assert.deepEqual(asked("How is it tested?"), ["backend/tests/test_stock.py"]);
  assert.ok(!asked("How is the stock counted?").some(isForATool));
  // Without tests of its own, the project has none.
  const untested = Object.fromEntries(Object.entries({ ...SHOP, ...TOOL }).filter(([path]) => !path.startsWith("backend/tests/")));
  assert.deepEqual(answerBySearch(await mapOf(untested), "How is it tested?").stops, []);
  // Someone who asks for exactly that still finds it.
  assert.equal(asked("How does search_styles work?")[0], ".agents/tools/design/scripts/core.py");
});

test("only the folders of those tools count, and not a folder with the same word in its name", () => {
  for (const path of [".agents/skills/a/run.py", "web/.claude/skills/a.md", ".cursor/rules/a.mdc", ".github/skills/a/run.py", ".yarn/plugins/a.cjs", ".devin/rules/a.md", ".claude-plugin/plugin.json", ".a-new-tool/skills/a/SKILL.md"]) assert.ok(isForATool(path), path);
  for (const path of ["agents/planner.py", "src/claude/client.ts", "cursor/move.ts", ".github/workflows/ci.yml", ".github/scripts/release.js", ".config/nvim/init.lua", "src/agents.ts", "x.agents/a.py", "skills/fire.ts", ".storybook/main.ts"]) assert.ok(!isForATool(path), path);
});

const page = (name: string, uses: string[] = []) => `${uses.map((u) => `import { ${u} } from "@/lib/${u}";\n`).join("")}export default function ${name}() {\n  return <main>{${uses.length ? `${uses[0]}()` : 1}}</main>;\n}\n`;
const helper = (name: string, uses = "") => `${uses && `import { ${uses} } from "./${uses}";\n`}export function ${name}() {\n  return ${uses ? `${uses}()` : 1};\n}\n`;
const SITE = {
  "README.md": "# Training\n", "next.config.ts": "export default {};\n", "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
  "src/app/page.tsx": page("HomePage"),
  "src/app/(app)/progress/page.tsx": page("ProgressPage", ["level", "plan", "steps"]),
  "src/lib/level.ts": helper("level", "plan"), "src/lib/plan.ts": helper("plan", "steps"), "src/lib/steps.ts": helper("steps", "days"), "src/lib/days.ts": helper("days"),
};
const doorOf = async (files: Record<string, string>) => highlightsTour(await mapOf(files)).stops.find((s) => s.title === "The front door")!;

test("the tour of a Next.js site starts at its home page, and not at the page that uses the most", async () => {
  const door = await doorOf(SITE);
  assert.equal(door.path, "src/app/page.tsx");
  assert.match(door.caption, /^The first page people see\./);
  // The home page can be in a folder for the language, or in one that isn't in the address.
  const { "src/app/page.tsx": home, ...others } = SITE;
  assert.equal((await doorOf({ ...others, "src/app/[locale]/(marketing)/page.tsx": home })).path, "src/app/[locale]/(marketing)/page.tsx");
  // Without a home page it stays at the one that leads the furthest, and makes no promise.
  const only = await doorOf(others);
  assert.equal(only.path, "src/app/(app)/progress/page.tsx");
  assert.doesNotMatch(only.caption, /first page/);
  // What goes around every page says so.
  const around = await doorOf({ ...SITE, "src/app/layout.tsx": page("RootLayout", ["level", "plan", "steps"]) });
  assert.deepEqual([around.path, around.caption.split(".")[0]], ["src/app/layout.tsx", "This file goes around every page, so you see it wherever you are"]);
});

test("of a list with labels, the description is quoted, and no stars around it", () => {
  const read = (...comment: string[]) => openingWords("src/sets.ts", `${comment.join("\n")}\n\nexport const SETS = ["a"];\n`);
  assert.equal(read("// ***********", "// *Title: Fixture Sets*", "// *Author: Kim Cruz*", "// *Description: Says which samples belong together.*", "// ***********"), "Says which samples belong together.");
  assert.equal(read("/**", " * Name: Dark theme for the editor", " * Description: Colours that are easy on the eyes at night", " * Author: Kim Cruz", " */"), "Colours that are easy on the eyes at night.");
  assert.equal(read("// Title: Keeps the samples apart"), "Keeps the samples apart.");
  assert.equal(read("/* Shows moving pictures on top of the screen. *", " */"), "Shows moving pictures on top of the screen.");
  // These stars belong to what the author says.
  assert.equal(read("// Releases the packages in packages/*"), "Releases the packages in packages/*.");
  assert.equal(read("// Draws the **whole** picture again."), "Draws the whole picture again.");
});
