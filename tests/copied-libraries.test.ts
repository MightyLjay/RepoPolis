import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseFiles, walk, type Folder } from "../lib/folders.ts";
import { highlightsTour } from "../lib/local-answer.ts";
import { copiedPlugin, isCopiedLibrary } from "../lib/copied-libraries.ts";
import { isMade, libraryIn } from "../lib/made.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest } from "./helpers.ts";

const long = (name: string, lines: number) => `function ${name}() {\n${"  work();\n".repeat(lines)}}\n`;

/** A school system in Django, with an editor, charts and a stylesheet that someone copied into it. */
const SCHOOL = {
  "README.md": "# School\n",
  "manage.py": "import os\n",
  "school/urls.py": "from students import views\n",
  "students/views.py": "from students.models import Student\n\ndef marks(request):\n    return Student\n",
  "students/models.py": "class Student:\n    pass\n",
  "templates/base.html": '<html><head><link rel="stylesheet" href="/static/css/school.css"></head><body><script src="/static/js/ckeditor/ckeditor.js"></script><script src="/static/js/marks.js"></script></body></html>\n',
  "static/css/school.css": "body { margin: 0 }\n",
  "static/js/marks.js": long("marks", 20),
  "static/js/ckeditor/ckeditor.js": long("editor", 900),
  "static/js/ckeditor/config.js": "CKEDITOR.editorConfig = function () {};\n",
  "static/js/ckeditor/lang/fr.js": "CKEDITOR.lang.fr = {};\n",
  "static/js/ckeditor/plugins/link/dialogs/link.js": long("link", 400),
  "static/js/amcharts/amcharts.js": long("charts", 800),
  "static/js/amcharts/plugins/export/libs/fabric.js/fabric.js": long("fabric", 2000),
  "static/js/DataTables/DataTables-1.10.13/js/dataTables.bootstrap.js": long("table", 300),
  "static/js/DataTables/JSZip-2.5.0/jszip.js": long("zip", 300),
  "static/sass/bootstrap-sass/_bootstrap-sprockets.scss": "$a: 1;\n",
  "static/sass/bootstrap-sass/bootstrap/_alerts.scss": "$a: 1;\n",
};
const paths = (project: Record<string, string>) => chooseFiles(Object.entries(project).map(([path, text]) => ({ path, size: text.length })), true).files.map((f) => f.path);

test("a library that someone copied into a website stays off the map, and a file that a page loads doesn't", async () => {
  const map = await mapOf(SCHOOL);
  const own = Object.keys(SCHOOL).filter((path) => !/ckeditor|amcharts|DataTables|bootstrap-sass/.test(path));
  assert.deepEqual(map.files.filter((f) => !f.unread).map((f) => f.path).sort(), own.sort());
  assert.deepEqual(map.files.filter((f) => f.unread).map((f) => f.path), ["static/js/ckeditor/ckeditor.js"]);
  // The tour used to stop at the editor, because nothing else is as long.
  assert.ok(highlightsTour(map).stops.every((s) => !/ckeditor|amcharts/.test(s.path)));
});

test("a folder on someone's computer is read the same way", async () => {
  const folder = (at: string): Folder<{ size: number }> => ({
    list: async () => {
      const names = [...new Set(Object.keys(SCHOOL).filter((p) => p.startsWith(at)).map((p) => p.slice(at.length).split("/")[0]))];
      return names.map((name) => (Object.hasOwn(SCHOOL, at + name) ? { name, open: async () => ({ size: 1 }) } : { name, folder: folder(`${at}${name}/`) }));
    },
  });
  const { found } = await walk(folder(""));
  const chosen = chooseFiles(found, false);
  assert.deepEqual(chosen.files.map((f) => f.path).sort(), paths(SCHOOL).sort());
  assert.ok(chosen.leftOut.some((f) => f.path === "static/js/ckeditor/ckeditor.js"));
});

test("what people write about a library stays on the map", () => {
  const own = [
    "static/js/leaflet/map.js", "static/js/angular/routes.js", // named after what they use, without the library itself
    "src/components/swiper/swiper.js", "app/javascript/select2/select2.js", "src/js/slick/slick.js", // source code
    "public/theme/bootstrap/bootstrap.css", "public/theme/bootstrap/style.css", // the site's own style beside it
    "scss/bootstrap/_variables.scss", "scss/bootstrap/_bootstrap.scss", // a few changes
    "static/js/bootstrap-custom/bootstrap-custom.js", "assets/docs-1.2/start.js",
    "moment/moment.js", "lib/index.js", // the library's own project
    "packages/leaflet/leaflet.js", "packages/core/index.js",
  ];
  assert.deepEqual(paths(Object.fromEntries(own.map((path) => [path, "a"]))).sort(), [...own].sort());
});

test("libraries that Visual Studio put next to the code stay off the map", () => {
  const shop = ["Shop.sln", "Shop/Program.cs", "Shop/wwwroot/js/cart.js", "Shop/wwwroot/css/shop.css"];
  const theirs = ["packages/Newtonsoft.Json.13.0.1/lib/net45/Newtonsoft.Json.xml", "packages/jQuery.3.6.0/Content/Scripts/jquery-3.6.0.js", "Shop/wwwroot/lib/jquery/dist/jquery.js", "Shop/wwwroot/lib/signalr/signalr.js"];
  assert.deepEqual(paths(Object.fromEntries([...shop, ...theirs].map((path) => [path, "a"]))).sort(), [...shop].sort());
});

test("folders full of plug-ins, and libraries with their version in the name, stay off the map", () => {
  const theirs = ["assets/plugins/icheck/icheck.js", "assets/plugins/select2/dist/js/select2.js", "assets/plugins/flot/flot.js", "assets/plugins/horizontal-timeline/js/timeline.js", "web/static/plugins/jqgrid-5.7.0/grid.js", "Scripts/vendors/angular.js", "Scripts/vendors/loading-bar.js"];
  const own = ["assets/js/shop.js", "plugins/mine/index.js", "static/plugins/reports/reports.js", "Scripts/app/home.js"];
  assert.deepEqual(paths(Object.fromEntries([...own, ...theirs].map((path) => [path, "a"]))).sort(), [...own].sort());
});

test("a jQuery plug-in says that it's by other people, and the first tour goes past it", async () => {
  const map = await mapOf({
    "README.md": "# Vote\n",
    "index.php": '<?php include "header.php"; ?><html><body><script src="scripts/jquery.mobilemenu.js"></script></body></html>\n',
    "header.php": "<h1>Vote</h1>\n",
    "results.php": '<?php include "header.php"; ?><html><body></body></html>\n',
    "scripts/jquery.mobilemenu.js": long("menu", 700),
    "scripts/jquery.custom.js": long("own", 5),
  });
  assert.equal(purposesOf(map).get("scripts/jquery.mobilemenu.js")?.text, "A library by other people, copied into this project: jquery.mobilemenu.");
  assert.ok(!highlightsTour(map).stops.some((s) => s.path === "scripts/jquery.mobilemenu.js"));
  assert.ok(!map.files.find((f) => f.path === "scripts/jquery.custom.js")?.made);
  assert.equal(copiedPlugin("js/jquery.flexslider.js", "FlexSlider"), undefined); // the plug-in's own project
  assert.equal(copiedPlugin("src/jquery.menu.js", "site"), undefined);
});

test("a library is known by its notes, also when they begin in another way", () => {
  const site = { name: "shop" };
  assert.equal(libraryIn("js/a.js", `/*!\n * jQuery JavaScript Library v3.3.1 -ajax${",-ajax/jsonp".repeat(20)}\n * https://jquery.com/\n * Released under the MIT license\n */\n`, site), "jQuery JavaScript Library v3.3.1");
  assert.equal(libraryIn("js/a.js", "/**\n * @license AngularJS v1.3.15\n * (c) 2010-2014 Google, Inc. http://angularjs.org\n * License: MIT\n */\n", site), "AngularJS v1.3.15");
  const nameless = "/* -----\n/* Author : Vincent Garreau  - vincentgarreau.com\n/* MIT license: http://opensource.org/licenses/MIT\n/* v2.0.0\n/* ----- */\n";
  assert.equal(libraryIn("js/particles.js", nameless, site), "particles");
  assert.equal(libraryIn("js/main.js", nameless, site), undefined);
  assert.equal(libraryIn("src/particles.js", nameless, site), undefined);
});

test("what .NET writes about the database isn't something to read first", () => {
  for (const path of ["Data/Migrations/ShopContextModelSnapshot.cs", "Migrations/20200805182225_AddOrders.cs", "Scripts/MicrosoftAjax.debug.js", "Scripts/knockout-2.0.0.debug.js"]) assert.ok(isMade(path, "", "shop"), path);
  assert.ok(isMade("Data/Model.cs", "// <auto-generated />\nusing System;\n", "shop"));
  assert.ok(isMade("src/option.ts", "// Next.js barrel file improvements (GENERATED FILE)\nexport * from './combobox'\n", "shop"));
  assert.ok(!isMade("src/clean.ts", "// Throws away every (generated) file of the day before.\nexport function clean() {}\n", "shop"));
  assert.ok(!isMade("Migrations/Configuration.cs", "using System;\n", "shop"));
});

test("looking for copied libraries stays quick with strange names", () => {
  const strange = ["1.".repeat(50_000), "-1.1".repeat(25_000), "jquery.".repeat(15_000), "a.min".repeat(20_000) + ".js", `${"bootstrap-".repeat(10_000)}x`];
  const inside = new Set([...strange, ...Array.from({ length: 20_000 }, (_, i) => `file${i}.min.min.min.js`)]);
  const time = quickest(1000, () => () => {
    for (const name of [...strange, "jquery", "plugins", "packages", "vendors"]) isCopiedLibrary(name, "static/js", inside);
    for (const name of strange) copiedPlugin(`static/${name}.js`, "shop");
  });
  assert.ok(time < 1000, `${time} ms`);
});
