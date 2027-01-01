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

test("a question that asks where something is starts at the best match, and not at a file that only uses it", async () => {
  const files = {
    "toot/settings.py": "def get_settings():\n    return {}\n\ndef get_setting(name):\n    return get_settings()[name]\n",
    "toot/diag.py": "from toot import settings\n\ndef show_settings():\n    print(settings.get_settings())\n",
    "toot/auth.py": "def login():\n    pass\n",
    "toot/cli.py": "from toot.auth import login\nfrom toot.diag import show_settings\n\ndef run_login():\n    login()\n",
  };
  const map = await mapOf(files), where = answerBySearch(map, asks), how = answerBySearch(map, "How does login work?");
  assert.deepEqual(where.stops.slice(0, 2).map((s) => s.path), ["toot/settings.py", "toot/diag.py"]);
  assert.match(where.text, /The best match comes first\.$/);
  // How something works is a way through the code, so there the order is that of the program.
  assert.deepEqual(how.stops.map((s) => s.path), ["toot/cli.py", "toot/auth.py"]);
  assert.match(how.text, /Each one comes before the files it uses\.$/);
});

test("settings come before a story about them, a description of them, and the file that makes their folder a package", async () => {
  const blog = await paths({
    "src/types/config.ts": "export interface SiteConfig { title: string }\nexport interface SettingsConfig { dark: boolean }\nexport interface PostsConfig { most: number }\nexport interface LinksConfig { all: string[] }\nexport const defineConfig = (config: SiteConfig) => config;\n",
    "src/env.d.ts": "interface Env { title: string }\ninterface EnvConfig { dark: boolean }\n",
    "src/config.ts": "export const config = { title: 'Blog' };\nexport const readConfig = () => config;\n",
    "src/content/posts/setting-your-settings.md": "# How to set your settings\n\nSettings, settings and more settings.\n",
  });
  assert.deepEqual(blog.slice(0, 2), ["src/config.ts", "src/types/config.ts"]);
  const django = await paths({
    "shop/settings/__init__.py": "from .base import *\n",
    "shop/settings/base.py": "DEBUG = False\nINSTALLED_APPS = ['shop']\n",
    "shop/reviews/settings/__init__.py": "default_app_config = 'shop.reviews'\n",
    "shop/reviews/settings/forms.py": "class SettingsForm:\n    pass\n",
  });
  assert.equal(django[0], "shop/settings/base.py");
});

test("a project without a file or folder for settings doesn't get the question", async () => {
  const go = (...names: string[]) => `package cobra\n\n${names.map((name) => `func ${name}() {}\n`).join("\n")}`;
  const cobra = {
    "completions.go": go("DefaultOption", "DescriptionsOption", "HiddenOption", "NoFilesOption", "NoSpaceOption", "FilterOption", "ErrorOption", "KeepOption"),
    ...Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`part${i}.go`, go(`Draw${i}`)])),
  };
  assert.ok(!suggestQuestions(await mapOf(cobra)).includes(asks));
  assert.ok(suggestQuestions(await mapOf({ ...cobra, "config/config.go": "package config\n\nfunc LoadConfig() {}\n" })).includes(asks));
  assert.ok(suggestQuestions(await mapOf({ "config/module.config.php": "<?php\nfunction config() { return []; }\n", "src/Module.php": "<?php\nclass Module { function open() { return []; } }\n", "src/Cart.php": "<?php\nclass Cart { function add() { return []; } }\n", "src/Shop.php": "<?php\nclass Shop { function show() { return []; } }\n" })).includes(asks));
});

test("a tool is known by the name of its settings", () => {
  assert.deepEqual(["eslint.config.mjs", ".babelrc", "babel.config.json", ".prettierrc.json", "vitest.config.unit.ts", "config.js", "app.config.ts", "eslint.config.test.js"].map(toolOf), ["eslint", "babel", "babel", "prettier", "vitest", undefined, undefined, undefined]);
  assert.ok(quickest(200, () => () => [`${"a".repeat(90_000)}.config`, `a${".config".repeat(12_000)}`, `.${"rc.".repeat(30_000)}`].map(toolOf)) < 200);
});
