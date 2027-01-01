import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { translationsIn } from "../lib/translations.ts";
import { mapOf, quickest } from "./helpers.ts";

const page = (title: string, lines = 5) => `# ${title}\n${"Something to read.\n".repeat(lines)}`;
const originals = async (...paths: string[]) => Object.fromEntries(translationsIn(await mapOf(Object.fromEntries(paths.map((path) => [path, page(path)])))));

test("a translation leads to its original, and a name that only looks like a language doesn't", async () => {
  assert.deepEqual(await originals("README.md", "README-de.md", "README.zh-CN.md", "README_ZH.md", "README-zh-Hans.md", "translations/README-ptbr.md"), {
    "README-de.md": "README.md", "README.zh-CN.md": "README.md", "README_ZH.md": "README.md", "README-zh-Hans.md": "README.md", "translations/README-ptbr.md": "README.md",
  });
  assert.deepEqual(await originals("errors/async.md", "errors/async.french.md", "errors/async.brazilian-portuguese.md"), { "errors/async.french.md": "errors/async.md", "errors/async.brazilian-portuguese.md": "errors/async.md" });
  // The English one is the one to show, also when the project itself speaks another language.
  assert.deepEqual(await originals("docs/en/start.md", "docs/fr/start.md", "docs/zh-cn/start.md"), { "docs/fr/start.md": "docs/en/start.md", "docs/zh-cn/start.md": "docs/en/start.md" });
  assert.deepEqual(await originals("docs/mock.md", "docs/mock.en-US.md"), { "docs/mock.md": "docs/mock.en-US.md" });
  // Without an English one it's the first.
  assert.deepEqual(await originals("help/ja/start.md", "help/de/start.md"), { "help/ja/start.md": "help/de/start.md" });
  // "id", "is" and "no" are words too. Next to a real translation they're languages.
  assert.deepEqual(await originals("user.md", "user-id.md", "what.md", "what-is-it.md", "docs/it/start.md", "docs/start.md"), {});
  assert.deepEqual(await originals("user.md", "user-id.md", "user-de.md"), { "user-id.md": "user.md", "user-de.md": "user.md" });
  assert.deepEqual(await originals("button.md", "button.stories.md", "log.md", "log-in.md", "docs/fr/only-here.md"), {});
});

const GUIDE = {
  "README.md": page("Best practices for Node", 80),
  "security/a1.md": page("Keep passwords safe", 9), "security/a1.french.md": page("Keep passwords safe", 40), "security/a1.polish.md": page("Keep passwords safe", 40), "security/a1.japanese.md": page("パスワード", 40),
  "security/a2.md": page("Limit the size of a request", 7), "security/a2.french.md": page("Limiter la taille des requêtes", 40),
  "errors/b1.md": page("Catching what goes wrong", 6), "errors/b2.md": page("Closing down gracefully", 8),
  "_vendor/docs/b3.md": page("Passwords of somebody else"),
};

test("a question finds a document by its title, once, and in the language of the question", async () => {
  const map = await mapOf(GUIDE), ask = (question: string) => answerBySearch(map, question).stops.map((s) => s.path);
  assert.deepEqual(ask("How do I store a password?"), ["security/a1.md"]);
  assert.deepEqual(ask("How do I catch things that go wrong?"), ["errors/b1.md"]);
  assert.deepEqual(ask("Comment limiter la taille ?"), ["security/a2.french.md"]);
  // A chapter that says it in its title comes before the folder's other documents.
  const book = await mapOf({ "README.md": page("A book"), "scope-closures/ch1.md": page("What's the Scope?"), "scope-closures/ch2.md": page("The Scope Chain"), "scope-closures/ch7.md": page("Using Closures"), "types/ch4.md": page("Coercing Values"), "types/ch1.md": page("Usage") });
  const inBook = (question: string) => answerBySearch(book, question).stops.map((s) => s.path)[0];
  assert.deepEqual(["What is a closure?", "What is the scope chain?", "How does coercion work?"].map(inBook), ["scope-closures/ch7.md", "scope-closures/ch2.md", "types/ch4.md"]);
});

test("next to code, a title only counts when no name fits the question", async () => {
  const map = await mapOf({
    "README.md": page("A shop"), "src/cart.js": "export function addToCart(item) {\n  return item;\n}\n", "src/index.js": 'import { addToCart } from "./cart.js";\naddToCart(1);\n',
    "docs/a.md": page("Why the cart is slow"), "docs/b.md": page("Moving to another warehouse"), "CHANGELOG.md": page("Warehouse 2.0"), ".github/ISSUE_TEMPLATE/c.md": page("The warehouse is wrong"),
  });
  const ask = (question: string) => answerBySearch(map, question).stops.map((s) => s.path);
  assert.deepEqual(ask("How does the cart work?"), ["src/cart.js"]);
  assert.deepEqual(ask("What about the warehouse?"), ["docs/b.md"]);
  assert.deepEqual(ask("What about zebras?"), []);
});

test("a part of a guide is as big as all its documents, but the folder of a language is no part", async () => {
  const tour = async (files: Record<string, string>) => highlightsTour(await mapOf(files)).stops.slice(1).map((s) => `${s.path}: ${s.caption}`);
  assert.deepEqual(await tour(GUIDE), [
    `security/a1.md: With translations, 6 of its documents are in this folder. This is the longest of them, with 10 lines. It's called "Keep passwords safe".`,
    `errors/b2.md: 2 of its documents are in this folder. This is the longest of them, with 9 lines. It's called "Closing down gracefully".`,
  ]);
  const course = { "README.md": page("A course"), "courses/web.md": page("Web"), "courses/web-fr.md": page("Le web"), "courses/web-de.md": page("Das Web"), "fr/a.md": page("Un"), "fr/b.md": page("Deux"), "en/a.md": page("One", 9), "en/b.md": page("Two") };
  assert.deepEqual(await tour(course), [
    "courses/web.md: With translations, 3 of its documents are in this folder. This is the original. It's called \"Web\".",
    "en/a.md: 2 of its documents are in this folder. This is the longest of them, with 10 lines. It's called \"One\".",
  ]);
});

test("finding translations stays quick with many documents and strange names", async () => {
  const map = await mapOf(Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`docs/${i % 2 ? "fr" : "en"}/${"a-".repeat(60)}${i >> 1}.md`, "# A\n"])));
  assert.equal(translationsIn(map).size, 750);
  const time = quickest(200, () => {
    const fresh = { ...map };
    return () => translationsIn(fresh);
  });
  assert.ok(time < 200, `${time} ms`);
});
