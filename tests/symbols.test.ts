import assert from "node:assert/strict";
import { test } from "node:test";
import { mapOf } from "./helpers.ts";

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

test("a file in a language we can't list has no floors at all", async () => {
  assert.equal((await mapOf({ "a.scss": ".a { color: red }" })).files[0].symbols, undefined);
});
