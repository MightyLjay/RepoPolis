import assert from "node:assert/strict";
import { test } from "node:test";
import { AutoImports } from "../lib/auto-imports.ts";
import { chooseFiles } from "../lib/folders.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { howUsed, howUsedShort, usageOf } from "../lib/usage.ts";
import { mapOf, quickest, roadsFrom } from "./helpers.ts";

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
  const ms = (run: () => unknown) => quickest(150, () => run);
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

test("a server's code leads to the pages that it shows by name", async () => {
  const site = {
    "app.js": 'app.get("/", (req, res) => res.render("home"));\napp.use((err, req, res, next) => res.status(500).render("errors/500"));\n// view("cart") without a page for it is no road, and neither is a file that is no page\nres.render("cart"); res.render("app");\n',
    "src/users.ts": "export const show = (req, res) => res.render(`users/show`, { user: req.user });\n",
    "views/home.ejs": '<%- include("partials/menu") %>\n<% include partials/foot %>\n<script src="/js/menu.js"></script>\n',
    "views/errors/500.pug": "extends ../layout\n\nblock content\n  include /partials/sorry\n",
    "views/layout.pug": "html\n  block content\n",
    "views/partials/sorry.pug": "p Sorry\n",
    "views/partials/menu.ejs": "<nav></nav>\n",
    "views/partials/foot.ejs": "<footer></footer>\n",
    "views/users/show.hbs": "{{#> card}}\n{{> avatar user=this}}\n{{/card}}\n",
    "views/partials/card.hbs": "<div></div>\n",
    "views/partials/avatar.hbs": "<img>\n",
    "public/js/menu.js": "let open = false;\n",
    "cart.js": "let items = [];\n",
  };
  assert.deepEqual(await roadsFrom("app.js", site), ["~views/errors/500.pug", "~views/home.ejs"]);
  assert.deepEqual(await roadsFrom("src/users.ts", site), ["~views/users/show.hbs"]);
  assert.deepEqual(await roadsFrom("views/home.ejs", site), ["public/js/menu.js", "~views/partials/foot.ejs", "~views/partials/menu.ejs"].sort());
  assert.deepEqual(await roadsFrom("views/errors/500.pug", site), ["~views/layout.pug", "~views/partials/sorry.pug"]);
  assert.deepEqual(await roadsFrom("views/users/show.hbs", site), ["~views/partials/avatar.hbs", "~views/partials/card.hbs"]);

  const laravel = {
    "routes/web.php": "<?php\nRoute::get('/', function () { return view('welcome'); });\nRoute::view('/about', 'pages.about');\n",
    "app/Http/Controllers/PostController.php": "<?php\nclass PostController {\n  function index() { return view('posts.index')->with('posts', []); }\n  function edit() { return Inertia::render('Posts/Edit'); }\n}\n",
    "resources/views/welcome.blade.php": "@extends('layouts.app')\n@include ('shared.menu')\n<x-alert type=\"info\"/>\n",
    "resources/views/pages/about.blade.php": "<p>About</p>\n",
    "resources/views/posts/index.blade.php": "<p>Posts</p>\n",
    "resources/views/layouts/app.blade.php": "<html></html>\n",
    "resources/views/shared/menu.blade.php": "<nav></nav>\n",
    "resources/views/components/alert.blade.php": "<div></div>\n",
    "resources/js/Pages/Posts/Edit.vue": "<template><p>Edit</p></template>\n",
  };
  assert.deepEqual(await roadsFrom("routes/web.php", laravel), ["~resources/views/pages/about.blade.php", "~resources/views/welcome.blade.php"]);
  assert.deepEqual(await roadsFrom("app/Http/Controllers/PostController.php", laravel), ["~resources/js/Pages/Posts/Edit.vue", "~resources/views/posts/index.blade.php"]);
  assert.deepEqual(await roadsFrom("resources/views/welcome.blade.php", laravel), ["~resources/views/components/alert.blade.php", "~resources/views/layouts/app.blade.php", "~resources/views/shared/menu.blade.php"]);

  const symfony = {
    "src/Controller/BlogController.php": "<?php\nclass BlogController {\n  function index() { return $this->render('blog/index.html.twig', []); }\n}\n",
    "templates/blog/index.html.twig": "{% extends 'base.html.twig' %}\n{{ include('blog/_post.html.twig') }}\n",
    "templates/blog/_post.html.twig": "<article></article>\n",
    "templates/base.html.twig": "<html></html>\n",
  };
  assert.deepEqual(await roadsFrom("src/Controller/BlogController.php", symfony), ["~templates/blog/index.html.twig"]);
  assert.deepEqual(await roadsFrom("templates/blog/index.html.twig", symfony), ["~templates/base.html.twig", "~templates/blog/_post.html.twig"]);
});

test("a page with gaps in it is read as a page, and a template that makes code isn't", async () => {
  const map = await mapOf({ "views/login.ejs": '<form action="/login"><input name="<%= field %>"></form>\n', "views/shop.ejs": "<title>Our shop</title>\n", "views/add.user.hbs": "<p></p>\n", "app/show.html.erb": "<p></p>\n", "plop/component.tsx.hbs": "export const {{name}} = 1;\n", "etc/nginx.conf.j2": "listen 80;\n", "views/menu.pug": "nav\n" });
  assert.deepEqual(Object.fromEntries(map.files.map((f) => [f.path, f.language])), { "app/show.html.erb": "html", "etc/nginx.conf.j2": "other", "plop/component.tsx.hbs": "other", "views/add.user.hbs": "html", "views/login.ejs": "html", "views/menu.pug": "pug", "views/shop.ejs": "html" });
  const says = purposesOf(map);
  assert.equal(says.get("views/login.ejs")?.text, "A template for a page: login.");
  assert.equal(says.get("views/shop.ejs")?.text, 'The page "Our shop".');
  assert.equal(says.get("views/menu.pug")?.text, "A template for a page: menu.");
  const { quotedUrls, viewNames } = await import("../lib/urls.ts");
  // A file that's made to cause trouble is read as fast as any other.
  for (const part of ["<%", "<% include ", "{{>", "{% include ", "@include(", "res.render(", "res.status(", "include ", "<x-a", "view( ", "->render(  ", "---\nlayout:", "---\n" + "a\n".repeat(9), "partial \"", "{{ define ", "\"a.css"]) {
    const text = part.repeat(20_000);
    const ms = quickest(150, () => () => { for (const language of ["html", "pug", "php", "javascript", "markdown"]) { viewNames(language, text); quotedUrls(text, language); } });
    assert.ok(ms < 150, `${ms} ms for ${part}`);
  }
});

test("a link to a page isn't use, and a page does use its layout", async () => {
  const menu = '<a href="index.html">Home</a> <a href="about.html">About</a> <a href="contact.html">Contact</a>\n';
  const page = `<link rel="stylesheet" href="style.css">\n${menu}`;
  const map = await mapOf({ "index.html": `${page}<p>Hello</p>\n`, "about.html": page, "contact.html": page, "style.css": "p { color: red; }\n" });
  const usage = usageOf(map);
  assert.deepEqual([usage.get("style.css"), usage.get("about.html"), usage.get("nothing.html")], [{ uses: 3, links: 0 }, { uses: 0, links: 2 }, undefined]);
  const stops = highlightsTour(map).stops;
  assert.deepEqual(stops.filter((s) => /can be felt/.test(s.caption)).map((s) => s.path), ["style.css"], "nothing leans on a page because others link to it");
  const bare = await mapOf({ "index.html": menu, "about.html": menu, "contact.html": menu.replace('"index', '"home') });
  assert.match(highlightsTour(bare).stops.find((s) => s.title === "The crossroads")!.caption, /[^.]\. 2 other files link to it\.$/, "the page with the most links, when there's nothing else");
  assert.match(answerBySearch(map, "Where is the about page?").stops[0].caption, / 2 other files link to it\.$/);
  assert.equal(howUsed({ uses: 1, links: 0 }) + howUsed({ uses: 0, links: 1 }) + howUsed({ uses: 2, links: 1 }), "1 other file uses it.1 other file links to it.2 other files use it, and 1 links to it.");
  assert.deepEqual([howUsed(), howUsedShort(), howUsedShort({ uses: 1, links: 2 }), howUsedShort({ uses: 0, links: 1 })], ["", "used by 0 files", "used by 1 file, linked from 2", "linked from 1 file"]);

  // Django, Flask and Jinja: `extends` takes a page in, although its name ends with ".html" like that of a link.
  const site = { "app/views.py": 'from flask import render_template\ndef home():\n    return render_template("home.html")\n', "app/templates/home.html": '{% extends "base.html" %}\n{% include "menu.html" %}\n<a href="about.html">About</a>\n', "app/templates/base.html": "<html></html>\n", "app/templates/menu.html": "<nav></nav>\n", "app/templates/about.html": "<p></p>\n" };
  assert.deepEqual(await roadsOf(site), ["app/templates/home.html -> app/templates/about.html (link)", "~app/templates/home.html -> app/templates/base.html (import)", "~app/templates/home.html -> app/templates/menu.html (import)", "~app/views.py -> app/templates/home.html (link)"]);
});

test("the pages of a blog lead to their layout, and layouts to their parts and styles", async () => {
  const jekyll = {
    "_posts/2026-01-02-hello.md": "---\ntitle: Hello\nlayout: post\n---\n\nlayout: page\n",
    "_layouts/post.html": "---\nlayout: default\n---\n{{ content }}\n",
    "_layouts/default.html": '<link rel="stylesheet" href="{{ site.baseurl }}/style.css">\n<script src="{{ \'/js/menu.js\' | relative_url }}"></script>\n{% include menu.html %}{%- include foot.html year="2026" -%}\n<a href="{{ site.baseurl }}/about.html">About</a>\n',
    "_layouts/page.html": "---\nlayout: default\n---\n",
    "_layouts/menu.html": "<p>A layout with the same name as a part</p>\n",
    "_includes/menu.html": "<nav></nav>\n",
    "_includes/foot.html": "<!-- Who made the site. -->\n<footer></footer>\n",
    "about.html": "---\nlayout: page\n---\n<p></p>\n",
    "notes.md": "No layout here.\n\n---\nlayout: page\n---\n",
    "style.scss": "---\n---\np { color: red; }\n",
    "js/menu.js": "let open = false;\n",
  };
  assert.deepEqual(await roadsOf(jekyll), [
    "~_layouts/default.html -> _includes/foot.html (import)", "~_layouts/default.html -> _includes/menu.html (import)", "~_layouts/default.html -> about.html (link)",
    "~_layouts/default.html -> js/menu.js (import)", "~_layouts/default.html -> style.scss (import)", "~_layouts/page.html -> _layouts/default.html (import)",
    "~_layouts/post.html -> _layouts/default.html (import)", "~_posts/2026-01-02-hello.md -> _layouts/post.html (import)", "~about.html -> _layouts/page.html (import)",
  ]);
  const says = purposesOf(await mapOf(jekyll));
  assert.deepEqual(["_layouts/default.html", "_layouts/post.html", "_includes/menu.html", "_includes/foot.html"].map((path) => says.get(path)?.text), ["The layout around the pages: what they all have in common.", "The layout for one kind of page: post.", "A part of a page: menu.", "Who made the site."]);

  assert.deepEqual(await roadsOf({ // Hugo
    "layouts/_default/single.html": '{{- define "main" }}\n{{ partial "toc.html" . }}{{- partialCached "social" . -}}\n{{ end }}\n',
    "layouts/_default/baseof.html": '<body>{{ block "main" . }}{{ end }}</body>\n',
    "layouts/partials/toc.html": "<ul></ul>\n",
    "layouts/partials/social.html": "<p></p>\n",
  }), ["~layouts/_default/single.html -> layouts/_default/baseof.html (import)", "~layouts/_default/single.html -> layouts/partials/social.html (import)", "~layouts/_default/single.html -> layouts/partials/toc.html (import)"]);

  assert.deepEqual(await roadsOf({ // Shopify, Eleventy and Hexo
    "layout/theme.liquid": "{{ 'base.css' | asset_url | stylesheet_tag }}\n{% section 'header' %}\n{%- render 'icon', name: 'cart' -%}\n",
    "sections/header.liquid": "<header></header>\n",
    "snippets/icon.liquid": "<svg></svg>\n",
    "snippets/header.liquid": "<p>A snippet with the same name as a section</p>\n",
    "assets/base.css": "p { color: red; }\n",
    "content/index.njk": '---\nlayout: layouts/home.njk\n---\n{% include "list.njk" %}\n',
    "_includes/layouts/home.njk": "<body></body>\n",
    "_includes/list.njk": "<ul></ul>\n",
    "layout/post.ejs": "<%- partial('_partial/article', { item: page }) %>\n",
    "layout/_partial/article.ejs": '<article id="<%= item.id %>" class="entry"></article>\n<%- partial("date") %>\n',
    "layout/_partial/date.ejs": "<time></time>\n",
  }), [
    "~content/index.njk -> _includes/layouts/home.njk (import)", "~content/index.njk -> _includes/list.njk (import)", "~layout/_partial/article.ejs -> layout/_partial/date.ejs (import)",
    "~layout/post.ejs -> layout/_partial/article.ejs (import)", "~layout/theme.liquid -> assets/base.css (import)", "~layout/theme.liquid -> sections/header.liquid (import)", "~layout/theme.liquid -> snippets/icon.liquid (import)",
  ]);
  const article = await mapOf({ "article.ejs": '<article id="<%= item.id %>" class="entry"></article>\n' });
  assert.deepEqual(article.files[0].symbols?.map((s) => s.name), ["article"]);
});

test("pages made with SvelteKit lead to the project's own folder and to the file that gets their data", async () => {
  const site = {
    "package.json": "{}\n",
    "src/routes/+page.svelte": "<script>\n  import Nav from '$lib/Nav.svelte';\n  import { goto } from '$app/navigation';\n  let { data } = $props();\n</script>\n<Nav />\n",
    "src/routes/+page.server.ts": "import * as api from '$lib/server/api';\nexport const load = () => api.get();\n",
    "src/routes/+layout@.svelte": "<slot />\n",
    "src/routes/+layout.js": "export const ssr = false;\n",
    "src/lib/Nav.svelte": "<nav></nav>\n",
    "src/lib/server/api.ts": "export const get = () => 1;\n",
  };
  const roads = [
    "src/routes/+page.server.ts -> src/lib/server/api.ts (import)", "src/routes/+page.svelte -> src/lib/Nav.svelte (import)",
    "~src/routes/+layout@.svelte -> src/routes/+layout.js (import)", "~src/routes/+page.svelte -> src/routes/+page.server.ts (import)",
  ];
  assert.deepEqual(await roadsOf(site), roads);
  const map = await mapOf(site);
  assert.deepEqual(map.files.flatMap((f) => f.external), ["@sveltejs/kit"], "SvelteKit's own names are the only package");

  // Two sites in one project each have their own "$lib".
  const both = Object.fromEntries(["apps/shop", "docs"].flatMap((dir) => Object.entries(site).map(([path, code]) => [`${dir}/${path}`, code])));
  assert.deepEqual(await roadsOf(both), ["apps/shop", "docs"].flatMap((dir) => roads.map((road) => road.replaceAll("src/", `${dir}/src/`))).sort());
  // A project's own settings come first, as in SvelteKit itself, where "$app" is a folder.
  const itself = await roadsOf({ "tsconfig.json": '{ "compilerOptions": { "paths": { "$app/*": ["src/app/*"] } } }', "src/a.ts": "import { x } from '$app/x';\n", "src/app/x.d.ts": "export const x: 1;\n" });
  assert.deepEqual(itself, ["src/a.ts -> src/app/x.d.ts (import)"]);
});

test("what a Nuxt project uses by its name alone gets a road", async () => {
  const project = {
    "app/pages/index.vue": `<script setup lang="ts">
import type { Film } from '~~/types/film'
import { list } from '~/data/list'
const { cart } = useCart()
const { formatDate } = useDates()
const photo = ref<PhotoModal>()
</script>
<template>
  <!-- <OldCard /> -->
  <media-card :film="list[0]" @click="formatDate(cart)" />
  <LazyPhotoModal v-if="photo" />
  <NuxtLink to="/">Home</NuxtLink>
</template>
`,
    "app/components/media/Card.vue": "<template><StarsRate /> {{ formatVote(1) }}</template>\n",
    "app/components/StarsRate.vue": "<template><i></i></template>\n",
    "app/components/OldCard.vue": "<template><i></i></template>\n",
    "app/components/photo/PhotoModal.vue": "<template><b></b></template>\n",
    "app/composables/useCart.ts": "export const useCart = () => ({ cart: formatVote(2) });\n",
    "app/utils/format.ts": "export function formatVote(n: number) { return n; }\nexport function formatDate(d: Date) { return d; }\n",
    "app/data/list.ts": "export const list = [];\n",
    "types/film.ts": "export type Film = { name: string };\n",
    "server/api/pay.post.ts": "export default defineEventHandler(() => charge(formatVote(1)));\n",
    "server/utils/charge.ts": "export function charge(n: number) { return n; }\n",
  };
  const exact = ["app/pages/index.vue -> app/data/list.ts (import)", "app/pages/index.vue -> types/film.ts (import)"];
  assert.deepEqual(await roadsOf({ "nuxt.config.ts": "export default defineNuxtConfig({});\n", ...project }), [
    ...exact,
    "~app/components/media/Card.vue -> app/components/StarsRate.vue (import)", "~app/components/media/Card.vue -> app/utils/format.ts (import)",
    "~app/composables/useCart.ts -> app/utils/format.ts (import)", "~app/pages/index.vue -> app/components/media/Card.vue (import)",
    "~app/pages/index.vue -> app/components/photo/PhotoModal.vue (import)", "~app/pages/index.vue -> app/composables/useCart.ts (import)",
    "~server/api/pay.post.ts -> server/utils/charge.ts (import)",
  ]);
  // Other projects have to say where a name comes from, so there the same code uses something else. Vite needs a plugin for it.
  assert.deepEqual(await roadsOf({ "vite.config.ts": "export default {};\n", ...project }), exact);
  assert.equal((await roadsOf({ "vite.config.ts": "import Components from 'unplugin-vue-components/vite';\nexport default {};\n", ...project })).length, 9);
  // Two files with the same name: nobody can tell which one it is.
  const twice = await roadsOf({ "nuxt.config.ts": "", "pages/a.vue": "<template><Card /></template>\n", "components/a/Card.vue": "<template></template>\n", "components/b/Card.vue": "<template></template>\n" });
  assert.deepEqual(twice, []);
});

test("a page made to be slow is searched for names in a moment", () => {
  const utils = { source: { path: "utils/x.ts", content: "export const go = 1;\n", bytes: 1 }, language: "typescript", refs: { imports: [], urls: [], parsedBy: "none" as const } };
  const settings = { ...utils, source: { path: "nuxt.config.ts", content: "", bytes: 1 } };
  for (const piece of ["<!--", "const {", `const {${"a".repeat(1990)}!}`, "<a-a", "const ", "a"]) {
    const page = { ...utils, source: { path: "pages/a.vue", content: piece.repeat(Math.ceil(300_000 / piece.length)), bytes: 1 }, language: "vue" };
    const took = quickest(200, () => () => new AutoImports([settings, utils, page]).filesUsedBy(page));
    assert.ok(took < 200, `${piece.slice(0, 10)} took ${Math.round(took)} ms`);
  }
});
