// Where a name that's too long for a line goes on to the next one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { piecesOfText } from "../lib/long-names.ts";
import { quickest } from "./helpers.ts";

test("in a sentence, only a name that's too long for a line is cut", () => {
  assert.deepEqual(piecesOfText("Look at test_page_with_a_long_name_of_its_own on line 80."), ["Look at test_", "page_", "with_", "a_", "long_", "name_", "of_", "its_", "own on line 80."]);
  assert.deepEqual(piecesOfText("It uses RequestHandlerForEveryVisitor.ts."), ["It uses Request", "Handler", "For", "Every", "Visitor.", "ts."]);
  for (const text of ["", "GitHub and JavaScript, version 1.5. Look at user_name in app/main.py.", "Two\n\nparagraphs."]) assert.deepEqual(piecesOfText(text), [text]);
});

test("no letter of the sentence gets lost, and it stays quick", () => {
  for (const text of ["  two  spaces ", `a ${"x_".repeat(40)} b`, `${"aB".repeat(30)}\n${"/".repeat(50)}`]) assert.equal(piecesOfText(text).join(""), text);
  for (const text of ["a_".repeat(50_000), " ".repeat(100_000), "aB ".repeat(30_000)]) {
    const time = quickest(300, () => () => piecesOfText(text));
    assert.ok(time < 300, `${text.slice(0, 6)} ${time} ms`);
  }
});
