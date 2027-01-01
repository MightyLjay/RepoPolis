// "How is it tested?" leads to the tests themselves. And when there are none, RepoPolis says so.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, highlightsTour, suggestQuestions } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf } from "./helpers.ts";

const lines = (n: number, line: (i: number) => string) => Array.from({ length: n }, (_, i) => line(i)).join("\n");
const QUESTION = "How is it tested?";

test("the tests come before what helps them, what they compare with, and documents about testing", async () => {
  const map = await mapOf({
    "src/cart.ts": "export const add = (a: number, b: number) => a + b;\n",
    "src/cart.test.ts": 'import { add } from "./cart";\nimport { test } from "node:test";\ntest("adds", () => { add(1, 2); });\n',
    "test/setup-test-env.ts": 'import "dotenv/config";\nexport const testEnv = () => 1;\nexport const testUser = () => 2;\n',
    "test/test-utils.ts": "export const testCart = () => 1;\nexport const testOrder = () => 2;\nexport const testUser = () => 3;\n",
    "test/__snapshots__/cart.test.ts.snap": "exports[`adds 1`] = `3`;\n",
    "docs/testing.md": "# How we test\n\nWith tests.\n",
  });
  assert.equal(answerBySearch(map, QUESTION).stops[0]?.path, "src/cart.test.ts");
  assert.equal(answerBySearch(map, "Where are the tests?").stops[0]?.path, "src/cart.test.ts");
});

test("a project with only empty files for tests isn't said to have tests", async () => {
  const empty = "from django.test import TestCase\n\n# Create your tests here.\n";
  const map = await mapOf({ "shop/models.py": "class Product:\n    def price(self):\n        return 1\n", "shop/tests.py": empty, "users/tests.py": empty, "users/models.py": "class Profile:\n    def name(self):\n        return 1\n" });
  const { text, stops, diagram } = answerBySearch(map, QUESTION);
  assert.equal(text, "This project has files for tests, but there are none in them yet.");
  assert.deepEqual([stops, diagram], [[], null]);
  assert.ok(!suggestQuestions(map).includes(QUESTION));
});

test("without any tests the answer says that, and a question about something else isn't about tests", async () => {
  const map = await mapOf({ "src/cart.ts": "export const add = (a: number, b: number) => a + b;\n" });
  assert.equal(answerBySearch(map, QUESTION).text, "There are no tests on this map.");
  assert.equal(answerBySearch(map, "Are there any tests?").text, "There are no tests on this map.");
  assert.doesNotMatch(answerBySearch(map, "How are emails sent?").text, /tests/);
});

test("tests in a language that we don't read are tests, and not sample data", async () => {
  const map = await mapOf({
    "lib/shop.ex": "defmodule Shop do\nend\n",
    "test/cart_test.exs": "defmodule CartTest do\n  use ExUnit.Case\nend\n",
    "test/support/endpoint.ex": "defmodule Endpoint do\nend\n",
    "tests/database/profiles.test.sql": "select plan(1);\n",
    "tests/features/Login.feature": "Feature: Login\n",
    "tests/license-checks.sh": "echo ok\n",
    "rename_test.sh": "mv a b\n",
    "tests/TESTING.md": "# Testing guide\n",
    "tests/fixtures/long_test.exs": "1\n",
    "tests/users.csv": "a,b\n",
  });
  const says = purposesOf(map), is = (path: string) => says.get(path)!.text;
  assert.equal(is("test/cart_test.exs"), "Checks that this works: cart.");
  assert.equal(is("test/support/endpoint.ex"), "Part of the tests: endpoint.");
  assert.equal(is("tests/database/profiles.test.sql"), "Checks that this works: profiles.");
  assert.equal(is("tests/features/Login.feature"), "Says step by step what should work, and the tests try it: login.");
  assert.equal(is("tests/license-checks.sh"), "A script that helps with the tests: license checks.");
  assert.equal(is("tests/TESTING.md"), 'A document: "Testing guide".');
  assert.equal(is("rename_test.sh"), "A script to run by hand: rename test.");
  for (const path of ["tests/fixtures/long_test.exs", "tests/users.csv"]) assert.equal(is(path), "Sample data for the tests.", path);
  assert.ok(["test/cart_test.exs", "tests/database/profiles.test.sql", "tests/features/Login.feature"].includes(answerBySearch(map, QUESTION).stops[0]?.path));
});

test('"the longest piece of code" says when a test is longer', async () => {
  const code = { "src/shop.js": `import { ten } from "./ten";\n${lines(40, (i) => `export const part${i} = ten;`)}`, "src/ten.js": "export const ten = 10;\n" };
  const tower = async (tests: number) => highlightsTour(await mapOf({ ...code, "test/ten.test.js": `import { ten } from "../src/ten";\n${lines(tests, (i) => `test("${i}", () => ten);`)}` })).stops.find((s) => s.path === "src/shop.js" && s.title === "The tallest tower")?.caption;
  const names = { "src/main.js": 'import "./shop";\n' };
  Object.assign(code, names);
  assert.match((await tower(90))!, /^The longest piece of code, apart from the tests, with 41 lines\./);
  assert.match((await tower(5))!, /^The longest piece of code, with 41 lines\./);
  // A long example lies beside the code. And with nothing but tests, no piece of code is the longest.
  const beside = highlightsTour(await mapOf({ ...code, "examples/big.js": lines(90, (i) => `console.log(${i});`) })).stops.find((s) => s.title === "The tallest tower")?.caption;
  assert.match(beside!, /^The longest piece of the project's own code, with 41 lines\./);
  assert.deepEqual(highlightsTour(await mapOf({ "test/ten.test.js": 'test("ten", () => 10);\n' })).stops.map((s) => s.title), ["The inspector"]);
});
