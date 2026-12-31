import assert from "node:assert/strict";
import { test } from "node:test";
import { mapOf, quickest } from "./helpers.ts";

/** The floors of one file as "kind name:line+lines", with "Class." in front of its methods. */
async function floors(path: string, code: string): Promise<string[]> {
  const map = await mapOf({ [path]: code });
  return (map.files[0].symbols ?? []).map((s) => `${s.kind} ${s.in ? `${s.in}.` : ""}${s.name}:${s.line}+${s.lines}`);
}

test("TypeScript functions, arrow functions, classes and types are listed", async () => {
  assert.deepEqual(
    await floors("a.ts", `export function load() {\n  function inner() {}\n}\nconst save = () => {};\nexport class Store {\n  get() {}\n}\ninterface Item {}`),
    ["function load:1+3", "function save:4+1", "class Store:5+3", "method Store.get:6+1", "type Item:8+1"],
  );
});

test("a function that's handed to a helper is a floor too", async () => {
  // Express controllers, which are often nothing but these.
  assert.deepEqual(await floors("auth.js", `exports.login = asyncHandler(async (req, res) => {
  const check = () => {};
});
module.exports.logout = wrap(function (req, res) {});
userController.save = catchAsync(async (req) => {});
const getAll = expressAsyncHandler(async (req) => {});`), ["function login:1+3", "function logout:4+1", "function save:5+1", "function getAll:6+1"]);
  // React, one helper inside another.
  assert.deepEqual(await floors("Button.tsx", `export const Button = memo(forwardRef<A, B>(({ a }, ref) => {
  const click = () => {};
  return <a />;
}));
const Page = React.memo(React.forwardRef((p, ref) => <a />));
export const getUser = cache(async (id: string) => {});
export const addToCart = createAsyncThunk("cart/add", async () => {});`), ["function Button:1+4", "function Page:5+1", "function getUser:6+1", "function addToCart:7+1"]);
  // Shared in a list at the end.
  assert.deepEqual(await floors("a.js", "const one = make(() => 1);\nconst two = make(() => 2);\nconst three = make(() => 3);\nexport { one, x as two };"), ["function one:1+1", "function two:2+1"]);
  assert.deepEqual(await floors("a.js", "const one = make(() => 1);\nconst two = make(() => 2);\nmodule.exports = { one };"), ["function one:1+1"]);
});

test("a value that's made with a function isn't a floor", async () => {
  assert.deepEqual(await floors("a.js", `export const names = list.map((x) => x.name);
export const timer = setTimeout(() => {}, 5);
export const total = computed(() => 1);
export const table = pgTable("t", {}, () => []);
const calls = countCalls(() => {});
const Home = lazy(() => import("./Home"));
const Shop = onScreen(() => import("./Shop"));
const server = app.listen(3000, () => {});
const answer = await asyncTry(() => {});
const done = asyncHandler();`), []);
});

test("Python functions inside a class are methods", async () => {
  assert.deepEqual(await floors("a.py", "class K:\n    def m(self):\n        pass\n\n@app.route('/')\ndef home():\n    pass"), [
    "class K:1+3", "method K.m:2+2", "function home:6+2",
  ]);
});

test("Rust methods belong to the type they're written for", async () => {
  assert.deepEqual(await floors("a.rs", "struct S;\nimpl S {\n  fn go(&self) {}\n}\nfn main() {}"), ["class S:1+1", "method S.go:3+1", "function main:5+1"]);
});

test("functions in a page's script keep their real line numbers", async () => {
  assert.deepEqual(await floors("a.vue", `<template>\n</template>\n<script>\nfunction open() {}\n</script>`), ["function open:4+1"]);
});

test("Swift types, extensions and SwiftUI screens, also around #if lines", async () => {
  const code = `import SwiftUI
struct Home: View {
  #if os(iOS)
  let big = true
  #endif
  var body: some View {
    Text("Hi")
  }
  init() {}
}
extension Home {
  func more() {}
}
protocol Shape { func area() -> Double }
enum Kind { case a }
func top() {}`;
  assert.deepEqual(await floors("a.swift", code), [
    "class Home:2+9", "method Home.body:6+3", "method Home.init:9+1", "method Home.more:12+1", "type Shape:14+1", "method Shape.area:14+1", "type Kind:15+1", "function top:16+1",
  ]);
});

test("Dart functions are as long as their body", async () => {
  const code = `class Home extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Text("Hi");
  }
  int get size => 1;
}
enum Kind { a, b }
void main() {
  run();
}`;
  assert.deepEqual(await floors("a.dart", code), ["class Home:1+7", "method Home.build:3+3", "method Home.size:6+1", "type Kind:8+1", "function main:9+3"]);
});

test("functions at the top of an Astro page keep their real line numbers", async () => {
  assert.deepEqual(await floors("a.astro", "---\nconst a = 1;\nfunction go() {}\n---\n<p>Hi</p>\n<script>\nfunction click() {}\n</script>"), ["function go:3+1", "function click:7+1"]);
});

test("a web page's floors are its parts, named by id, heading, label or class, with its script in between", async () => {
  const page = [
    "<header class=\"top bar\">", "  <nav aria-label=\"Main menu\"><a href=\"/\">Home</a></nav>", "</header>", "<script>", "function start() {}", "</script>",
    "<main>", "  <section id=\"pricing\"><h2>Prices</h2></section>", "  <section>", "    <h2>Our <em>team</em></h2>", "    <form action=\"/join\"></form>", "  </section>",
    "  <div id=\"app\"></div>", "  <div class=\"plain\"></div>", "</main>", "<footer>Bye</footer>",
  ].join("\n");
  assert.deepEqual(await floors("index.html", page), [
    "part header.top:1+3", "part header.top.nav \"Main menu\":2+1", "function start:5+1", "part main:7+9", "part main.section#pricing:8+1",
    "part main.section \"Our team\":9+4", "part section \"Our team\".form /join:11+1", "part main.div#app:13+1", "part footer:16+1",
  ]);
  assert.deepEqual(await floors("a.svelte", "<section id=\"{id}\">\n  <h1>{title}</h1>\n</section>"), ["part section:1+3"], "a framework fills these in later");
  const list = "<section class=\"projects\">\n  <ul><li><h3>Finance</h3></li></ul>\n</section>\n<form action=\"#\"></form>";
  assert.deepEqual(await floors("b.html", list), ["part section.projects:1+3", "part form:4+1"], "not called after its first item, and # goes nowhere");
});

test("a file in a language we can't list has no floors at all", async () => {
  assert.equal((await mapOf({ "a.scss": ".a { color: red }" })).files[0].symbols, undefined);
});

test("PHP: use lines are taken out in one pass, also in a file made to be slow", async () => {
  const { codeOnly } = await import("../lib/symbols.ts");
  const php = "<?php\nuse App\\Models\\User;\nuse App\\{\n  Cart,\n  Price\n};\nclass Shop {\n  use HasFactory;\n  function f() { return new User(); }\n}";
  const clean = codeOnly("php", php);
  assert.ok(!clean.includes("Models") && !clean.includes("Cart"), clean);
  assert.ok(clean.includes("use HasFactory;"), "a trait inside a class is code, not an import");
  const ms = quickest(150, () => () => codeOnly("php", "use x\n".repeat(166_666)));
  assert.ok(ms < 150, `a 1 MB file took ${ms} ms`); // 1.1 s before
});
