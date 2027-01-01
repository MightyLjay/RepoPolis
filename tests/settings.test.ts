// "Where are the settings?" leads to the project's own settings, and not to those of the tools around its code.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toolOf } from "../lib/famous-files.ts";
import { answerBySearch, suggestQuestions } from "../lib/local-answer.ts";
import { mapOf, quickest } from "./helpers.ts";

const asks = "Where are the settings?";
const tools = {
  "eslint.config.mjs": "export default [];\n",
  "postcss.config.cjs": "module.exports = { plugins: {} };\n",
  "tooling/postcss-config.js": "export default {};\n",
  "jest.config.js": "module.exports = { verbose: true };\n",
  ".vscode/settings.json": '{ "editor.tabSize": 2 }\n',
};
const paths = async (files: Parameters<typeof mapOf>[0], question = asks) => answerBySearch(await mapOf(files), question).stops.map((s) => s.path);

test("the project's own settings come without those of its tools", async () => {
  const own = { "src/config.ts": 'export const config = { port: 3000 };\nexport const readConfig = () => config;\n', "src/env.ts": "export const env = process.env;\n", "src/index.ts": 'import { config } from "./config";\nimport { env } from "./env";\nconsole.log(config, env);\n' };
  assert.deepEqual((await paths({ ...tools, ...own })).sort(), ["src/config.ts", "src/env.ts"]);
  assert.ok((await paths({ ...tools, ...own }, "Where are the ESLint settings?")).includes("eslint.config.mjs"), "unless you ask for them");
});

test("what builds the whole site counts for more than what checks the code", async () => {
  const found = await paths({ ...tools, "svelte.config.js": "export default { kit: {} };\n", "src/routes/settings/+page.svelte": "<h1>Your settings</h1>\n" });
  assert.equal(found[0], "src/routes/settings/+page.svelte");
  assert.ok(!found.includes("eslint.config.mjs") && !found.includes(".vscode/settings.json"), found.join());
});

test("a project with only settings of tools doesn't get the question, but still gets an answer", async () => {
  const map = await mapOf({ ...tools, ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`src/part${i}.js`, `export const draw${i} = () => ${i};\n`])) });
  assert.ok(!suggestQuestions(map).includes(asks), suggestQuestions(map).join());
  assert.ok(answerBySearch(map, asks).stops.some((s) => s.path === "eslint.config.mjs"));
});

test("a tool is known by the name of its settings", () => {
  assert.deepEqual(["eslint.config.mjs", ".babelrc", "babel.config.json", ".prettierrc.json", "vitest.config.unit.ts", "config.js", "app.config.ts", "eslint.config.test.js"].map(toolOf), ["eslint", "babel", "babel", "prettier", "vitest", undefined, undefined, undefined]);
  assert.ok(quickest(200, () => () => [`${"a".repeat(90_000)}.config`, `a${".config".repeat(12_000)}`, `.${"rc.".repeat(30_000)}`].map(toolOf)) < 200);
});
