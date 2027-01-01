// A test checks what other code does. So it's no answer to "How are payments handled?", and a written plan is no test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isSupporting, isTest } from "../lib/files.ts";
import { answerBySearch } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf } from "./helpers.ts";

type Files = Parameters<typeof mapOf>[0];
const ask = async (files: Files, question: string) => answerBySearch(await mapOf(files), question);
const PAYING = "How are payments handled?";
const flask = {
  "src/app.py": "class App:\n    def run(self):\n        pass\n",
  "tests/test_basic.py": "def test_template_order():\n    pass\n",
  "tests/test_views.py": "def test_order_of_views():\n    pass\n",
};

test("an answer that only found tests says so", async () => {
  const two = await ask(flask, PAYING);
  assert.equal(two.text, "Only 2 files for tests match your question by name, so there may be no code for it here.");
  assert.equal(two.stops.length, 2);
  const one = { "src/app.py": flask["src/app.py"], "tests/test_basic.py": flask["tests/test_basic.py"] };
  assert.equal((await ask(one, PAYING)).text, "Only a file for tests matches your question by name, so there may be no code for it here.");
});

test("an answer with code in it doesn't, and neither does a question about the tests themselves", async () => {
  const shop = { ...flask, "src/pay.py": "def pay_order():\n    pass\n" };
  assert.doesNotMatch((await ask(shop, PAYING)).text, /^Only/);
  for (const question of ["How is the order tested?", "Which test is about the order?", "Where are the unit tests for views?", "How is it tested?", "What does test_basic.py do?", "What is test_template_order?"]) {
    const { text, stops } = await ask(flask, question);
    assert.ok(stops.length, question);
    assert.doesNotMatch(text, /^Only/, question);
  }
});

test("a test that logs in somewhere doesn't make a mailbox a login", async () => {
  const bot = { "bot/mailbox.py": "class MailAccount:\n    def fetch(self):\n        pass\n", "tests/test_mail.py": "def test_bad_login_is_reported():\n    pass\n" };
  const { text, stops } = await ask(bot, "How does logging in work?");
  assert.deepEqual(stops.map((s) => s.path), ["tests/test_mail.py"]);
  assert.match(text, /^Only a file for tests matches/);
});

test("a document that says how something should work is no test", async () => {
  const files = {
    "docs/specs/2026-05-26-auto-update-design.md": "# Auto update\n\nThe app looks for a new version.", "docs/specs/menu-spec.md": "# The menu\n\nWhat's in it.",
    "specs/login/product-spec.md": "# Logging in\n\nPeople use their email.", "docs/style_guide_test.md": "# Words we use\n\nShort ones.",
  };
  const is = purposesOf(await mapOf({ ...files, "src/main.ts": "export function main() {}\n" }));
  for (const [path, title] of [[0, "Auto update"], [1, "The menu"], [2, "Logging in"], [3, "Words we use"]].map(([i, t]) => [Object.keys(files)[i as number], t as string])) {
    assert.equal(is.get(path)?.text, `A document: "${title}".`);
    assert.ok(!isTest(path) && isSupporting(path), path);
  }
});

test("what a test is depends on the language", async () => {
  const py = "def new_table():\n    pass\n\nclass TableSpec:\n    pass\n", go = "package shop\n\nfunc NewSpec() {}\n";
  const is = purposesOf(await mapOf({ "app/table_spec.py": py, "app/form_specs.py": py, "shop/resource_spec.go": go, "shop/resource.go": "package shop\n\nfunc Load() {}\n" }));
  for (const [path, { text }] of is) assert.doesNotMatch(text, /^Checks that/, path);
  for (const path of ["app/table_spec.py", "shop/resource_spec.go", "src/PodSpec.java", "src/pod_spec.rs"]) assert.ok(!isTest(path) && !isSupporting(path), path);
  for (const path of ["src/cart.spec.ts", "src/cart_spec.rb", "spec/models/cart_spec.rb", "spec/fixtures/page.md", "test/notes.md", "tests/table_spec.py", "app/table_test.py", "shop/shop_test.go", "spec/init_spec.lua"]) assert.ok(isTest(path), path);
});
