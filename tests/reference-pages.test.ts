// Pages that a tool made from the code, such as Javadoc, stay off the map.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseFiles, walk, type Folder } from "../lib/folders.ts";
import { highlightsTour } from "../lib/local-answer.ts";
import { holdsReferencePages } from "../lib/reference-pages.ts";
import { mapOf, quickest } from "./helpers.ts";

const page = (name: string) => `<!DOCTYPE html>\n<html><head><title>${name}</title></head><body>\n${"<p>What it does.</p>\n".repeat(60)}<a href="index.html">Start</a></body></html>\n`;

/** A library in Java, with the pages that Javadoc made from it, and a website that leads to them. */
const LIBRARY = {
  "README.md": "# Tasks\n\nA list of tasks.\n",
  "docs/start.md": "# Start here\n",
  "src/main/java/com/tasks/Tasks.java": "package com.tasks;\n\n/** Keeps the tasks. */\npublic class Tasks {\n  public void add() {}\n}\n",
  "site/index.html": '<html><body><h1>Tasks</h1><a href="api/index.html">All classes</a></body></html>\n',
  "site/api/index.html": page("Overview"),
  "site/api/index-all.html": page("Index"),
  "site/api/help-doc.html": page("Help"),
  "site/api/element-list": "com.tasks\n",
  "site/api/script.js": "function show() {\n}\n",
  "site/api/com/tasks/Tasks.html": page("Tasks"),
  "site/api/com/tasks/package-summary.html": page("com.tasks"),
};
const OWN = ["README.md", "docs/start.md", "site/index.html", "src/main/java/com/tasks/Tasks.java"];

test("pages that Javadoc made stay off the map, and the one that a page leads to doesn't", async () => {
  const map = await mapOf(LIBRARY);
  assert.deepEqual(map.files.filter((f) => !f.unread).map((f) => f.path).sort(), OWN);
  assert.deepEqual(map.files.filter((f) => f.unread).map((f) => f.path), ["site/api/index.html"]);
  assert.ok(map.edges.some((e) => e.from === "site/index.html" && e.to === "site/api/index.html"));
  assert.ok(highlightsTour(map).stops.every((s) => !/\/api\//.test(s.path)));
});

test("a folder on someone's computer is read the same way", async () => {
  const folder = (at: string): Folder<{ size: number }> => ({
    list: async () => {
      const names = [...new Set(Object.keys(LIBRARY).filter((p) => p.startsWith(at)).map((p) => p.slice(at.length).split("/")[0]))];
      return names.map((name) => (Object.hasOwn(LIBRARY, at + name) ? { name, open: async () => ({ size: 1 }) } : { name, folder: folder(`${at}${name}/`) }));
    },
  });
  const chosen = chooseFiles((await walk(folder(""))).found, false);
  assert.deepEqual(chosen.files.map((f) => f.path).sort(), OWN);
});

test("when a project has nothing else, its pages are on the map", () => {
  const files = ["README.md", "api/index.html", "api/index-all.html", "api/help-doc.html", "api/element-list", "api/com/Tasks.html"].map((path) => ({ path, size: 100 }));
  assert.ok(chooseFiles(files, true).files.some((f) => f.path === "api/com/Tasks.html"));
  // And when they stand at the top, as on a branch for GitHub Pages, they are the project.
  assert.equal(chooseFiles(["index.html", "index-all.html", "help-doc.html", "element-list", "com/Tasks.html"].map((path) => ({ path, size: 100 })), true).files.length, 5);
});

test("each tool is known by the files that it puts beside its pages", () => {
  // What really stands in these folders, as far as it isn't the name of a class.
  const made: Record<string, string> = {
    "square/retrofit, Javadoc": "allclasses-frame.html allclasses-noframe.html constant-values.html deprecated-list.html help-doc.html index-all.html index.html overview-tree.html package-list retrofit script.js stylesheet.css",
    "JetBrains/Exposed, Dokka": "exposed-core exposed-dao images index.html navigation.html package-list scripts styles ui-kit",
    "leethomason/tinyxml2, Doxygen": "annotated.html doxygen.css doxygen.svg dynsections.js index.html menudata.js tabs.css",
    "quantopian/zipline, Sphinx": "_sources _static genindex.html index.html objects.inv searchindex.js",
    "googlemaps/js-markerclusterer, TypeDoc": ".nojekyll assets classes index.html interfaces modules.html",
    "caolan/async, JSDoc": "all.js.html index.html scripts styles",
    "bestmomo/laravel5-example, phpDocumentor": "classtrees_WideImage.html elementindex.html errors.html index.html li_WideImage.html media",
    "Alamofire/Alamofire, Jazzy": "Classes Classes.html css docsets index.html js search.json undocumented.json",
  };
  for (const [name, inside] of Object.entries(made)) assert.ok(holdsReferencePages(new Set(inside.split(" "))), name);
});

test("what people write themselves stays on the map", () => {
  const written: Record<string, string> = {
    "a site": "index.html navigation.html scripts styles images about.html",
    "a travel agency": "index.html package.html index.js lib assets",
    "a school": "index.html modules.html assets classes.html",
    "documents about an API": "index.html index.md overview.md authentication.md errors.md",
    "a manual for Sphinx": "conf.py index.rst _static api.rst Makefile",
    "a style for Doxygen": "Doxyfile doxygen.css header.html mainpage.md",
    "a library": "src package-list README.md stylesheet.css",
    "an app": "index.html scripts styles main.js assets",
  };
  for (const [name, inside] of Object.entries(written)) assert.ok(!holdsReferencePages(new Set(inside.split(" "))), name);
});

test("looking for such pages stays quick in a folder with many strange names", () => {
  const names = ["index.html", "scripts", "styles", "elementindex.html", ...Array.from({ length: 50_000 }, (_, i) => `${"a.js.".repeat(i % 24)}${i}`), "classtrees_".repeat(9_000), "a".repeat(100_000)];
  const inside = new Set(names);
  assert.ok(quickest(200, () => () => holdsReferencePages(inside)) < 200);
});
