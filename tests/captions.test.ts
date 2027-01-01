// What a stop says about a file without functions, such as a page, a style sheet or a list of fixed values.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { openingWords } from "../lib/opening.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest } from "./helpers.ts";

type Files = Parameters<typeof mapOf>[0];
const tour = async (files: Files) => highlightsTour(await mapOf(files)).stops;
const numbered = (n: number, line: (i: number) => string) => Array.from({ length: n }, (_, i) => line(i)).join("\n");

test("a stop says what a file is for, and not only how many lines it has", async () => {
  const site = {
    "src/index.js": 'import { App } from "./App";\nimport "./theme.css";\nApp();\n',
    "src/App.js": 'import { ADD } from "./constants";\nexport function App() { return ADD; }\n',
    "src/cart.js": 'import { ADD } from "./constants";\nimport "./theme.css";\nexport function addToCart() { return ADD; }\n',
    "src/constants/index.js": 'export const ADD = "ADD";\nexport const REMOVE = "REMOVE";\n',
    "src/theme.css": numbered(60, (i) => `.part-${i} { color: red; }`),
  };
  const stops = await tour(site), of = (path: string) => stops.find((s) => s.path === path)?.caption ?? "";
  assert.match(of("src/constants/index.js"), /^Fixed values that other files use\. 2 other files use it\./);
  // The list of files says the same about it.
  assert.equal(purposesOf(await mapOf(site)).get("src/constants/index.js")!.text, "Fixed values that other files use.");
  assert.match(of("src/theme.css"), /How things look: colours, sizes and layout/);

  const { stops: found } = answerBySearch(await mapOf({ "src/search/search-icon.svelte": "<svg></svg>\n", "src/draw.js": "export function draw() {}\n" }), "How does searching work?");
  assert.match(found[0].caption, /^Found by "searching"\. It draws a part of the screen: search icon\./);
});

test("a caption doesn't say the same thing twice", async () => {
  const shop = {
    "config.php": '<?php\n$conn = mysqli_connect("localhost", "root", "", "shop");\n',
    "add-pie.php": '<?php\ninclude "config.php";\nmysqli_query($conn, "INSERT INTO pies (name) VALUES (\'apple\')");\n',
    "index.php": "<?php include 'config.php'; ?>\n<html><body><h1>Pies</h1><a href='add-pie.php'>Add</a></body></html>\n",
  };
  for (const { caption } of answerBySearch(await mapOf(shop), "How is data saved?").stops) {
    assert.equal(caption.match(/adds to the table|to (the|its) database/g)?.length ?? 1, 1, caption);
  }
  // A page that has a title is called by it.
  const pages = { "templates/list.html": "<html><head><title>Our pies</title></head><body><p>Pies</p></body></html>\n", "templates/one.html": "<html><body><p>Pie</p></body></html>\n" };
  const says = new Map(answerBySearch(await mapOf(pages), "How are pages shown?").stops.map((s) => [s.path, s.caption]));
  assert.match(says.get("templates/list.html")!, /^It's the page "Our pies"\. (?!It's)/);
  assert.match(says.get("templates/one.html")!, /^It's a page\. (?!It's)/);
});

test("a first tour doesn't stop at an empty file", async () => {
  const use = (name: string) => `import shop\nfrom shop.cart import Cart\n\ndef ${name}():\n    return Cart()\n`;
  const stops = await tour({ "shop/__init__.py": "", "shop/cart.py": "class Cart:\n    pass\n", "pay.py": use("pay"), "send.py": use("send"), "wrap.py": use("wrap") });
  assert.ok(stops.some((s) => s.path === "shop/cart.py"));
  assert.ok(!stops.some((s) => s.path === "shop/__init__.py"), stops.map((s) => s.path).join());
});

test("a course with many small programs starts at the program that runs them, and not at Rust's build script", async () => {
  const main = "fn main() {\n    println!(\"1\");\n}\n";
  const exercises = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`exercises/lesson${i}.rs`, main]));
  const course = {
    ...exercises,
    "Cargo.toml": '[package]\nname = "course"\n',
    "build.rs": main,
    "src/main.rs": "mod check;\nmod list;\nmod watch;\nuse check::check;\n\nfn main() {\n    check();\n}\n",
    "src/check.rs": "use crate::DEBUG;\npub fn check() {}\n",
    "src/list.rs": "pub fn list() {}\n",
    "src/watch.rs": "pub fn watch() {}\n",
  };
  const door = async (files: Files) => (await tour(files)).find((s) => s.title === "The front door")!;
  const start = await door(course);
  assert.equal(start.path, "src/main.rs");
  assert.match(start.caption, /^The program starts here/);
  // Without it, one of the lessons is a place to begin.
  const lessons = await door({ ...exercises, "build.rs": main });
  assert.match(lessons.path, /^exercises\//);
  assert.match(lessons.caption, /14 separate programs/);
});

test("an author's sentence that leads to a short list comes with that list", () => {
  const about = (text: string) => openingWords("quiz.rs", `${text}\n\nfn main() {}\n`);
  assert.equal(about("// This quiz tests:\n// - Generics\n// - Traits\n//\n// An imaginary school has a new system."), "This quiz tests: Generics and Traits.");
  assert.equal(about("// Shows the shop's pages:\n// - the cart,\n// - the list of pies,\n// - one pie."), "Shows the shop's pages: the cart, the list of pies and one pie.");
  // A list with more to read isn't part of the sentence.
  assert.equal(about("// Keeps what you want to buy:\n// - every pie is one line, with how many you want of it\n// - and its price"), "Keeps what you want to buy.");
  const long = `// This quiz tests:\n${numbered(4000, () => "// - Generics")}\n// -`;
  assert.ok(quickest(300, () => () => about(long)) < 300);
});

test("a style sheet belongs to its page, and not to the page's test", async () => {
  const says = purposesOf(await mapOf({ "src/App.js": "export function App() { return 1; }\n", "src/App.test.js": 'import { App } from "./App";\ntest("it works", () => App());\n', "src/App.css": "p { color: red; }\n" }));
  assert.equal(says.get("src/App.css")!.text, "How App.js looks: its colours, sizes and layout.");
});

test("a stop says what a class can do, and not that it's called like its file", async () => {
  const spring = (body: string, name: string) => `package io.shop;\n\nimport org.springframework.web.bind.annotation.*;\n\n@RestController\n@RequestMapping("/orders")\npublic class ${name} {\n${body}\n}\n`;
  const map = await mapOf({
    "src/main/java/io/shop/OrdersApi.java": spring('  @GetMapping\n  public Orders getOrders() { return all; }\n  @PostMapping\n  public Order createOrder() { return null; }', "OrdersApi"),
    "src/main/java/io/shop/BadOrderException.java": "package io.shop;\n\npublic class BadOrderException extends Exception {\n  public String getReason() { return reason; }\n}\n",
    "src/main/java/io/shop/ErrorPrinter.java": "package io.shop;\n\npublic class ErrorPrinter {\n  public void handle() {}\n}\n",
    "src/main/java/io/shop/ErrorCounter.java": "package io.shop;\n\n/** Keeps the score of what went wrong. */\npublic class ErrorCounter {\n  public void countOne() {}\n  public void countAll() {}\n}\n",
    "src/test/java/io/shop/OrdersApiTest.java": "package io.shop;\n\npublic class OrdersApiTest {\n  void getsOrders() { new OrdersApi().getOrders(); }\n  void testOrder() {}\n}\n",
  });
  const caption = (question: string, name: string) => answerBySearch(map, question).stops.find((s) => s.title === `${name}.java`)?.caption;
  assert.equal(caption("How are requests handled?", "OrdersApi"), "It answers requests to the server: orders. It can get orders and create order. 1 other file uses it.");
  assert.equal(caption("How is it tested?", "OrdersApiTest"), 'Found by "tested". It checks that OrdersApi.java works.');
  const errors = "How are errors handled?";
  assert.equal(caption(errors, "BadOrderException"), 'Found by "errors". It\'s an error that the code can report: bad order.');
  assert.equal(caption(errors, "ErrorCounter"), 'Found by "errors". Its author wrote: "Keeps the score of what went wrong."');
  // "It can handle." would be nothing new, so this one stays as it was.
  assert.equal(caption(errors, "ErrorPrinter"), 'Found by "errors". It holds ErrorPrinter and handle.');
  // One function of many is still worth looking at, and so is a part of the screen that starts far down in its file.
  const screen = await mapOf({ "src/StaffLogin.jsx": `import React from "react";\nconst DemoSignIn = () => <p>Demo</p>;\nconst Starting = () => <p>Starting</p>;\n${"\n".repeat(20)}export function StaffLogin() {\n  return <form><DemoSignIn /><Starting /></form>;\n}\n` });
  assert.match(answerBySearch(screen, "How does staff login work?").stops[0].caption, /Look at StaffLogin on line 24\./);
});
