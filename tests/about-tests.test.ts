// "How is it tested?" leads to the tests themselves. And when there are none, RepoPolis says so.
import assert from "node:assert/strict";
import { test } from "node:test";
import { holdsTests } from "../lib/analyze.ts";
import { answerBySearch, highlightsTour, suggestQuestions } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest } from "./helpers.ts";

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

test("what only checks something is no test, so a project without tests is said to have none", async () => {
  // A shop from a course, a hospital, and a window with a box for "show password": none of them has a test.
  const shop = await mapOf({
    "backend/routes/uploadRoutes.js": "import path from 'path';\n\nfunction checkFileType(file, cb) {\n  cb(null, path.extname(file.originalname));\n}\n\nexport default checkFileType;\n",
    "backend/server.js": "import upload from './routes/uploadRoutes.js';\n\nupload();\n",
    "frontend/src/setupTests.js": "import '@testing-library/jest-dom/extend-expect';\n",
    "frontend/src/pages/Verify.js": "export function verifyAccount() {\n  return true;\n}\n",
  });
  const hospital = await mapOf({
    "admin/patient_lab_test.php": "<?php\nfunction add_lab_test() {\n  return 1;\n}\n",
    "src/util/TestDBConnection.java": "public class TestDBConnection {\n  public static void main(String[] args) {}\n}\n",
    "Login.vb": "Public Class Login\n    Private Sub Showpass_CheckedChanged(sender As Object, e As EventArgs)\n    End Sub\nEnd Class\n",
  });
  for (const map of [shop, hospital]) {
    for (const question of [QUESTION, "Does it have unit tests?", "How do I run the tests?", "Is there a test suite?"]) {
      const { text, stops } = answerBySearch(map, question);
      assert.deepEqual([text, stops.map((s) => s.path)], ["There are no tests on this map.", []], question);
    }
    assert.ok(!suggestQuestions(map).includes(QUESTION));
  }
  // This asks for the file, and not for tests of it.
  assert.equal(answerBySearch(shop, "How is an upload checked?").stops[0]?.path, "backend/routes/uploadRoutes.js");
});

test("without a test that we know, files that are about testing still say how it's done", async () => {
  const found = async (path: string, text = "x\n") => answerBySearch(await mapOf({ "src/shop.c": "int check_price(void) {\n  return 1;\n}\n", [path]: text }), QUESTION).stops.map((s) => s.path);
  for (const path of ["test.c", "tools/run-tests.sh", "docs/TESTING.md", ".github/workflows/test.yml", ".github/workflows/unit-tests.yml"]) assert.deepEqual(await found(path), [path]);
  for (const path of [".github/workflows/latest.yml", "check.txt", "app/controllers/Test.php", "docs/lab-testing-prices.md"]) assert.deepEqual(await found(path), [], path);
});

test("in Rust the tests can stand in the code itself", async () => {
  const withTests = (name: string, mark = "#[cfg(test)]\nmod tests {") => `pub fn ${name}(a: u32) -> u32 {\n    a + 1\n}\n\n${mark}\n    use super::*;\n\n    #[test]\n    fn adds_one() {\n        assert_eq!(${name}(1), 2);\n    }\n}\n`;
  const code = { "src/main.rs": "mod cart;\nmod till;\n\nfn main() {\n    cart::total(1);\n}\n\nfn check_args() -> bool {\n    true\n}\n", "src/till.rs": withTests("pay", "#[cfg(all(test, unix))]\n#[allow(unused)]\npub(crate) mod checks {") };
  const map = await mapOf({ ...code, "src/cart.rs": withTests("total") });
  const { text, stops } = answerBySearch(map, QUESTION);
  assert.deepEqual(stops.map((s) => s.path).sort(), ["src/cart.rs", "src/till.rs"]);
  assert.match(text, /^2 files here have to do with testing\./);
  assert.match(stops[0].caption, /^Its own tests are in the same file\./);
  // `mod tests;` says that they're in a file of their own, and that one is the answer.
  const apart = await mapOf({ ...code, "src/cart.rs": "pub fn total(a: u32) -> u32 {\n    a + 1\n}\n\n#[cfg(test)]\nmod tests;\n", "src/cart/tests.rs": "use super::*;\n\n#[test]\nfn adds_one() {\n    assert_eq!(total(1), 2);\n}\n" });
  assert.equal(apart.files.find((f) => f.path === "src/cart.rs")?.tests, undefined);
  assert.equal(answerBySearch(apart, QUESTION).stops[0]?.path, "src/cart/tests.rs");
});

test("looking for tests inside Rust code stays quick in a file that's made to slow us down", () => {
  const hostile = ["#[cfg(test)]\n".repeat(60_000), `#[cfg(test)]\n${"#[allow(a)]\n".repeat(60_000)}`, `#[cfg(test${" ".repeat(700_000)}`];
  for (const text of hostile) assert.ok(quickest(200, () => () => holdsTests("rust", text)) < 200);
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
