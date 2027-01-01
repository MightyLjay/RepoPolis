// The first tour only says "the project starts here", "the biggest test" and "people wrote this" about files where that's true.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageByFile } from "../lib/file-routes.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest } from "./helpers.ts";

const lines = (n: number, line: (i: number) => string) => Array.from({ length: n }, (_, i) => line(i)).join("\n");
const stopsOf = async (files: Parameters<typeof mapOf>[0]) => {
  const map = await mapOf(files);
  return { map, stops: new Map(highlightsTour(map).stops.map((s) => [s.title, s])), says: (path: string) => purposesOf(map).get(path)!.text };
};

test("the biggest test is a test, and not a sample, a helper or something to measure speed with", async () => {
  const code = { "src/lib.py": "def paint():\n    return 1\n" };
  const { stops, says } = await stopsOf({
    ...code,
    "tests/test_paint.py": "from src.lib import paint\n\ndef test_paint():\n    assert paint() == 1\n",
    "tests/benchmarks/speed-src/numpy_test_array.py": lines(90, (i) => `def test_${i}(): pass`),
    "tests/mocks/pretend_server.py": lines(80, (i) => `def answer_${i}(): pass`),
    "tests/fixtures/test_long.py": lines(70, (i) => `def part_${i}(): pass`),
  });
  assert.equal(stops.get("The inspector")?.path, "tests/test_paint.py");
  assert.equal(says("tests/benchmarks/speed-src/numpy_test_array.py"), "Helps to measure how fast the code is.");

  const without = await stopsOf({ ...code, "tests/mocks/pretend_server.py": lines(80, (i) => `def answer_${i}(): pass`) });
  assert.equal(without.stops.get("The inspector"), undefined, "no stop is better than a wrong one");
  assert.doesNotMatch(highlightsTour(without.map).text, /tested/);
});

test("an integration test in Java is a test, also when other tests use it", async () => {
  const user = (name: string, uses = "") => `package shop;\n\nclass ${name} {\n${lines(12, (i) => `  void part${i}() { ${uses} }`)}\n}\n`;
  const { stops, says } = await stopsOf({ "src/main/java/shop/Cart.java": user("Cart"), "src/test/java/shop/TokenLoginIT.java": `${user("TokenLoginIT")}// 1\n// 2\n`, "src/test/java/shop/CartTest.java": user("CartTest", "TokenLoginIT.start();") });
  assert.equal(stops.get("The inspector")?.path, "src/test/java/shop/TokenLoginIT.java");
  assert.equal(says("src/test/java/shop/TokenLoginIT.java"), "Checks that this works: token login.");
});

test("tests that run on a page in the browser are tests too", async () => {
  const { stops, says } = await stopsOf({ "js/reveal.js": "export function reveal() {}\n", "test/test-markdown.html": `<script src="../node_modules/qunit/qunit/qunit.js"></script>\n<h1>Markdown</h1>\n${lines(40, (i) => `<p>${i}</p>`)}`, "test/assets/page.html": lines(90, (i) => `<p>${i}</p>`) });
  assert.equal(stops.get("The inspector")?.path, "test/test-markdown.html");
  assert.equal(says("test/test-markdown.html"), "A page that runs tests in the browser: markdown.");
});

const remix = {
  "app/root.tsx": 'import { Outlet } from "@remix-run/react";\nimport { Menu } from "./menu";\nexport default function App() { return <html><body><Menu /><Outlet /></body></html>; }\n',
  "app/menu.tsx": "export function Menu() { return <nav>Menu</nav>; }\n",
  "app/routes/_index.tsx": 'import { Link } from "@remix-run/react";\nexport default function Index() { return <Link to="/notes">Notes</Link>; }\n',
  "app/routes/notes.$noteId.tsx": 'import { useLoaderData } from "@remix-run/react";\nexport default function Note() { return <p>{useLoaderData()}</p>; }\n',
  "app/routes/_auth/logout.tsx": 'import { redirect } from "@remix-run/node";\nexport const action = async () => redirect("/");\nexport const loader = async () => redirect("/");\n',
  "app/routes/settings/profile/index.tsx": 'import { Form } from "@remix-run/react";\nimport { Menu } from "../../../menu";\nexport default function Profile() { return <Form><Menu /></Form>; }\n',
  "mocks/index.js": 'const { setupServer } = require("msw/node");\nconst server = setupServer();\nserver.listen();\n',
};

test('"How is it tested?" starts at the tests, and not at what measures speed', async () => {
  const { map } = await stopsOf({ "src/lib.py": "def paint():\n    return 1\n", "tests/test_paint.py": "from src.lib import paint\n\ndef test_paint():\n    assert paint() == 1\n", "tests/benchmarks/speed/test_numpy_test.py": lines(90, (i) => `def test_${i}(): pass`) });
  assert.equal(answerBySearch(map, "How is it tested?").stops[0]?.path, "tests/test_paint.py");
});

test("a site made with Remix starts at the frame around its pages", async () => {
  const { stops, says, map } = await stopsOf(remix);
  assert.equal(stops.get("The front door")?.path, "app/root.tsx");
  assert.match(stops.get("The front door")!.caption, /^This file goes around every page/);
  assert.equal(says("app/root.tsx"), "The frame around every page.");
  assert.equal(says("app/routes/_index.tsx"), "The home page.");
  assert.equal(says("app/routes/notes.$noteId.tsx"), "The page at /notes/$noteId.");
  assert.equal(says("app/routes/settings/profile/index.tsx"), "The page at /settings/profile.");
  assert.equal(says("app/routes/_auth/logout.tsx"), "Answers requests to /logout.");
  const shown = answerBySearch(map, "How are pages shown?").stops.map((s) => s.path);
  assert.ok(shown.includes("app/root.tsx") && shown.includes("app/routes/_index.tsx") && !shown.includes("app/routes/_auth/logout.tsx"), shown.join());
});

test("a pretend server is never where a project starts", async () => {
  const { stops } = await stopsOf({ "mocks/index.js": "const a = require('./answers');\na.listen();\n", "mocks/answers.js": "exports.listen = () => 1;\n", "shop/server.js": "const cart = require('./cart');\ncart.open();\n", "shop/cart.js": "exports.open = () => 1;\n" });
  assert.equal(stops.get("The front door")?.path, "shop/server.js");
});

test("the address of a page comes from the name of its file, by the rules of its tool", () => {
  const at = (path: string, ...external: string[]) => pageByFile({ path, external, symbols: [] });
  assert.deepEqual(at("src/routes/__root.tsx", "@tanstack/react-router"), { is: "frame", address: "/" });
  assert.deepEqual(at("apps/app/routes/(app)/$slug/route.tsx", "@tanstack/react-router"), { is: "frame", address: "/$slug" });
  assert.deepEqual(at("src/routes/_layout/items.tsx", "@tanstack/react-router"), { is: "page", address: "/items" });
  assert.deepEqual(at("src/routes/api/auth.$.ts", "@tanstack/react-start"), { is: "answer", address: "/api/auth/*" });
  assert.deepEqual(at("app/_layout.tsx", "expo-router"), { is: "frame", address: "/" });
  // A helper of a page, a name with rules of its own, and a project that only has a folder with the same name.
  assert.equal(at("app/routes/login.server.ts", "react-router"), undefined);
  assert.equal(at("app/routes/sitemap[.]xml.ts", "react-router"), undefined);
  assert.equal(at("src/routes/Login.jsx", "react-router"), undefined);
  assert.equal(at("server/routes/users.js", "express"), undefined);
  assert.ok(quickest(200, () => () => at(`app/routes/${"a.".repeat(40_000)}tsx`, "react-router")) < 200);
});

test('files in "min" at the top were made by a tool', async () => {
  const { stops, map } = await stopsOf({ "src/moment.js": `import { ten } from "./ten";\n${lines(30, (i) => `export const part${i} = ten;`)}`, "src/ten.js": "export const ten = 10;\n", "min/locales.js": `;(function (global, factory) {\n${lines(200, (i) => `  var month${i} = ${i};`)}\n})(this);\n` });
  assert.equal(map.files.find((f) => f.path === "min/locales.js")?.made, true);
  assert.ok(![...stops.values()].some((s) => s.path.startsWith("min/")), [...stops.values()].map((s) => s.path).join());
});
