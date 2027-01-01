import assert from "node:assert/strict";
import { test } from "node:test";
import { hasFirstTour, highlightsTour } from "../lib/local-answer.ts";
import { mapOf } from "./helpers.ts";

const text = (title: string, lines = 3) => `# ${title}\n${"One more line to read.\n".repeat(lines)}`;
const tour = async (files: Record<string, string>) => highlightsTour(await mapOf(files));
const short = ({ stops }: { stops: { path: string; title: string }[] }) => stops.map((s) => `${s.title}: ${s.path}`);

/** A book like "You Don't Know JS". */
const BOOK = {
  "README.md": text("A book about JavaScript", 400),
  "LICENSE.txt": text("Do what you like", 300),
  "CONTRIBUTING.md": text("How to help", 300),
  ".github/PULL_REQUEST_TEMPLATE.md": text("Your change", 300),
  "get-started/README.md": text("Get Started"),
  "get-started/ch1.md": text("What is JavaScript?", 20),
  "get-started/ch2.md": text("Surveying JS", 30),
  "scope/ch1.md": text("What's the Scope?", 40),
  "scope/ch2.md": text("Lexical Scope", 50),
  "scope/ch10.md": text("Closures", 60),
  "scope/apA.md": text("Exploring Further", 45),
  "grammar/values.md": text("Values", 90),
  "grammar/coercion.md": text('So-called "Coercion"', 200),
};

test("the first tour of a book goes through its parts, and doesn't end at the readme", async () => {
  const book = await tour(BOOK);
  assert.deepEqual(short(book), ["The welcome sign: README.md", "Scope: scope/ch1.md", "Get started: get-started/README.md", "Grammar: grammar/coercion.md"]);
  assert.deepEqual(book.stops.slice(1).map((s) => s.caption), [
    `4 of its documents are in this folder. They begin with this one. It's called "What's the Scope?".`,
    `3 of its documents are in this folder. Its readme says what's in it. It's called "Get Started".`,
    `2 of its documents are in this folder. This is the longest of them, with 201 lines. It's called "So-called 'Coercion'".`,
  ]);
  assert.equal(book.text, "4 stops to begin with, chosen from the map: what it's for and what's in 3 of its folders.");
  // The longest document gets a stop of its own when it isn't one yet.
  const more = await tour({ ...BOOK, "scope/ch3.md": text("The Scope Chain", 500) });
  assert.deepEqual(more.stops.at(-1), { path: "scope/ch3.md", title: "The longest read", caption: `The longest of all these documents, with 501 lines. It's called "The Scope Chain".` });
  assert.match(more.text, /^5 stops to begin with, .+: what it's for, what's in 3 of its folders, and its longest document\.$/);
  // A script that checks the links and the footer of the pages aren't what the book is about.
  const checked = await tour({ ...BOOK, "scripts/check.py": "def check(links):\n    return [link for link in links if link]\n", "_includes/footer.html": "<footer><p>Made with love</p></footer>\n" });
  assert.deepEqual(short(checked), short(book));
});

test("a translation isn't a part of its own, and a version isn't a chapter", async () => {
  const guide = await tour({
    "README.md": text("Best practices"),
    "README.french.md": text("Bonnes pratiques", 900),
    "security/headers.md": text("Secure headers", 30),
    "security/headers.brazilian-portuguese.md": text("Headers seguros", 90),
    "security/headers-zh-Hans.md": text("安全", 90),
    "security/secrets.md": text("Keep secrets out", 20),
    "translations/README-de.md": text("Gute Praxis", 900),
    "translations/README-it.md": text("Buone pratiche", 900),
    "releases/17.03.md": text("Release 17.03"),
    "releases/18.09.md": text("Release 18.09", 40),
    "_vendor/moby/api.md": text("Engine API", 2000),
    "_vendor/moby/spec.md": text("Image spec", 2000),
  });
  assert.deepEqual(short(guide), ["The welcome sign: README.md", "Releases: releases/18.09.md", "Security: security/headers.md"]);
  // Nothing but translations of the readme: there's nowhere else to go.
  const only = await tour({ "README.md": text("A plan"), "translations/README-de.md": text("Ein Plan"), "translations/README-it.md": text("Un piano"), "translations/README-fr.md": text("Un plan") });
  assert.equal(only.stops.length, 1);
});

test("a program in a language that isn't read still gets a tour, and says so", async () => {
  const code = (lines: number) => "local M = {}\n".repeat(lines);
  const files = {
    "README.md": text("A plugin manager"),
    "core/loader.lua": code(80), "core/cache.lua": code(20),
    "view/render.lua": code(50), "view/text.lua": code(10),
    "core/_generated.lua": code(3000),
    "tests/core/a_spec.lua": code(400), "tests/core/b_spec.lua": code(400),
    "data/prices.csv": "1,2\n".repeat(900), ".gitignore": "node_modules\n".repeat(900), "package-lock.json": "{\n}\n",
  };
  const plugin = await tour(files);
  assert.deepEqual(plugin.stops.map((s) => s.path), ["README.md", "core/loader.lua", "view/render.lua"]);
  assert.equal(plugin.stops[1].caption, "2 of its files are in this folder. This is the longest of them, with 80 lines.");
  assert.match(plugin.text, /RepoPolis doesn't read this kind of file, so it can't say how they work together\.$/);
  // Without a readme too.
  const bare = Object.fromEntries(Object.entries(files).filter(([path]) => path !== "README.md"));
  assert.equal(hasFirstTour(await mapOf(bare)), true);
  assert.equal(hasFirstTour(await mapOf({ "data/a.csv": "1", "data/b.csv": "2", "data/c.csv": "3" })), false);
});

test("a program with many documents is still about its code", async () => {
  const documents = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`docs/part-${i + 1}.md`, text(`Part ${i + 1}`, 30)]));
  const program = await tour({ "README.md": text("A shop"), "index.js": `import { price } from "./price.js";\n${"console.log(price);\n".repeat(60)}`, "price.js": "export const price = 3;\n", ...documents });
  assert.deepEqual(short(program).slice(0, 2), ["The welcome sign: README.md", "The front door: index.js"]);
  assert.ok(!program.stops.some((s) => s.path.startsWith("docs/")));
});
