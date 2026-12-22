import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseFiles } from "../lib/folders.ts";
import { mapOf } from "./helpers.ts";

/** Roads as text: "index.html -> about.html (link)", with "~" in front when it's an estimate. */
async function roadsOf(project: Record<string, string>) {
  const map = await mapOf(project);
  return map.edges.map((e) => `${e.estimated ? "~" : ""}${e.from} -> ${e.to} (${e.type})`).sort();
}

test("a plain website gets exact roads for links, styles, scripts and images", async () => {
  const roads = await roadsOf({
    "index.html": `<link rel="stylesheet" href="css/style.css?v=2"><script src="js/main.js"></script>
      <a href="about.html#team">About</a> <a href="blog/">Blog</a> <img src="images/logo.png">`,
    "about.html": `<a href="/">Home</a> <a href="./index.html">Home again</a>`,
    "blog/index.html": `<a href="../about">About</a><img srcset="../images/s.jpg 480w, ../images/l.jpg 1080w">`,
    "css/style.css": `@import "base.css"; @import url(theme.css); /* url(../images/old.png) */
      body { background: url(../images/logo.png) } @font-face { src: url("../fonts/a.eot?#iefix") }`,
    "css/base.css": "", "css/theme.css": "", "js/main.js": "",
    "images/logo.png": "", "images/s.jpg": "", "images/l.jpg": "", "images/old.png": "", "fonts/a.eot": "",
  });
  assert.deepEqual(roads, [
    "about.html -> index.html (link)",
    "blog/index.html -> about.html (link)",
    "blog/index.html -> images/l.jpg (media)",
    "blog/index.html -> images/s.jpg (media)",
    "css/style.css -> css/base.css (import)",
    "css/style.css -> css/theme.css (import)",
    "css/style.css -> fonts/a.eot (media)",
    "css/style.css -> images/logo.png (media)",
    "index.html -> about.html (link)",
    "index.html -> blog/index.html (link)",
    "index.html -> css/style.css (import)",
    "index.html -> images/logo.png (media)",
    "index.html -> js/main.js (import)",
  ]);
});

test("file names people really write still work", async () => {
  const roads = await roadsOf({
    "index.html": `<img src="images/my photo (1).png"><img src="images/my%20dog.jpg"><img src="images\\cat.gif"><img src="Images/Logo.PNG"><img src=plain.webp>`,
    "images/my photo (1).png": "", "images/my dog.jpg": "", "images/cat.gif": "", "images/logo.png": "", "plain.webp": "",
  });
  assert.equal(roads.length, 5, roads.join("\n"));
  assert.ok(roads.every((r) => !r.startsWith("~")));
});

test("switched-off, broken and outside links don't become roads", async () => {
  const map = await mapOf({
    "index.html": "",
    "logo.png": "",
    "sub/page.html": `<!-- <img src="../logo.png"> --> <a href="index.html">broken: there is no sub/index.html</a>
      <a href="#top">top</a> <a href="mailto:a@b.c">mail</a> <a href="{{ url }}">template</a> <img src="data:image/png;base64,AAAA">
      <img src="../../../index.html"> <a href="https://example.com/index.html">away</a> <script src="https://cdn.example.org/x.js"></script>`,
  });
  assert.deepEqual(map.edges, []);
  // A script from another site is something the page uses. A link to another site isn't.
  assert.deepEqual(map.files.find((f) => f.path === "sub/page.html")!.external, ["cdn.example.org"]);
});

test("styles and scripts inside a page count as the page's own", async () => {
  const roads = await roadsOf({
    "index.html": `<style>@import "a.css"; body { background: url(bg.png) }</style>
      <script type="module">import { x } from "./x.js";</script> <div style="background: url('card.jpg')"></div>`,
    "a.css": "", "bg.png": "", "x.js": "", "card.jpg": "",
  });
  assert.deepEqual(roads, [
    "index.html -> a.css (import)", "index.html -> bg.png (media)", "index.html -> card.jpg (media)", "index.html -> x.js (import)",
  ]);
});

test("page and image names inside other code are estimates, and only when the file exists", async () => {
  const roads = await roadsOf({
    "home.html": "", "login.php": "", "images/hero.jpg": "",
    "js/app.js": `if (ok) location.href = "home.html?id=" + id; const pic = 'images/hero.jpg'; const no = "missing.html";`,
    "save.php": `<?php header("Location: login.php"); ?><a href="home.html">Home</a>`,
    "app/views.py": `return render_template("shop.html")`,
    "app/templates/shop.html": "",
  });
  assert.deepEqual(roads, [
    "~app/views.py -> app/templates/shop.html (link)",
    "~js/app.js -> home.html (link)",
    "~js/app.js -> images/hero.jpg (media)",
    "~save.php -> home.html (link)",
    "~save.php -> login.php (link)",
  ]);
});

test("images imported by code are exact, and found in public/", async () => {
  const roads = await roadsOf({
    "src/App.tsx": `import logo from "./logo.svg";\nexport const App = () => <img src="/hero.png" />;`,
    "src/logo.svg": "", "public/hero.png": "",
  });
  assert.deepEqual(roads, ["src/App.tsx -> src/logo.svg (media)", "~src/App.tsx -> public/hero.png (media)"]);
});

test("media becomes a building without being opened, whatever its size", async () => {
  const { files, skipped } = chooseFiles([{ path: "film.mp4", size: 900_000_000 }, { path: "huge.js", size: 900_000_000 }], false);
  assert.deepEqual(files, [{ path: "film.mp4", size: 900_000_000 }]);
  assert.equal(skipped, 1);
  const map = await mapOf({ "film.mp4": "" });
  assert.deepEqual([map.files[0].language, map.files[0].lines, map.files[0].parsedBy], ["video", 0, "none"]);
});

test("text made to be slow is searched for addresses and imports in a moment, and still finds them", async () => {
  const { attributeUrls, tagUrls } = await import("../lib/urls.ts");
  const { LANGUAGES } = await import("../lib/languages.ts");
  const ms = (run: () => unknown) => {
    const started = performance.now();
    run();
    return Math.round(performance.now() - started);
  };
  const jsImports = (text: string) => LANGUAGES.javascript.regex!.flatMap((re) => [...text.matchAll(new RegExp(re.source, re.flags))].map((m) => m[1]));
  const times = {
    page: ms(() => tagUrls("<a ".repeat(333_333))),
    style: ms(() => attributeUrls("div", "style", "url(".repeat(250_000))),
    script: ms(() => jsImports("import ".repeat(150_000))),
  };
  assert.ok(Object.values(times).every((t) => t < 150), JSON.stringify(times)); // 1.1 to 2.1 s before

  assert.deepEqual(tagUrls(`<a class="x" href="page.html" title="<?= $t ?>">Go</a> <img\n src="logo.png">`).map((u) => u.url), ["page.html", "logo.png"]);
  assert.deepEqual(attributeUrls("div", "style", "background: url('a.png'), url(b.png)").map((u) => u.url), ["a.png", "b.png"]);
  assert.deepEqual(jsImports(`import {\n  important,\n  exported\n} from "./shop";\nexport * from './cart';\nimport type { A } from "./types";`), ["./shop", "./cart", "./types"]);
});
