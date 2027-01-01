import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch } from "../lib/local-answer.ts";
import { thePart, whatItShows } from "../lib/page-parts.ts";
import { pieceInCaption } from "../lib/tour.ts";
import { mapOf, quickest } from "./helpers.ts";

const parts = (...names: string[]) => names.map((name, i) => ({ name, kind: "part" as const, line: i + 1, lines: 2 }));

test("a part of a page is told in plain words", () => {
  const said = (name: string) => whatItShows(parts(name)).replace(/^It shows |\.$/g, "");
  assert.deepEqual([
    "form", "form#pay", "form.d-flex", 'form "Log in"', "form /cart/add", "form#login-form", "form#form1", "nav.navbar", 'nav "Main"', "nav#main-nav", "header.border-b", "aside", "article.card", "dialog#sure",
    "main#main-content", 'main "Newsletter"', "section#ourTeam", 'section "The "best" bread"', "div#root", "div#nav", "div#header", "div#imageShow", "div#main-content", "div", "section#{{ id }}",
  ].map(said), [
    "a form", 'a form called "pay"', "a form", 'a form called "Log in"', "a form that goes to /cart/add", 'a form called "login"', "a form", "a menu", 'a menu called "Main"', "a menu", "a header", "a side part", "an article", 'a window called "sure"',
    "the main part of the page", 'a part called "Newsletter"', 'a section called "our team"', `a section called "The 'best' bread"`, 'a part called "root"', "a menu", "a header", 'a part called "image show"', 'a part called "main content"', "a part", "a section",
  ]);
  // A heading of more than 40 letters was cut off in the middle of a word.
  assert.equal(said('section "Everything that you can order from our b"'), 'a section called "Everything that you can order from our…"');
  assert.equal(thePart("form#pay"), 'the form called "pay"');
  assert.equal(thePart("article"), "the article");
});

test("the parts of a page that say the most come first, and the same ones are counted", () => {
  assert.equal(whatItShows(parts("div#wrapper", "header", "main", "form")), "It shows a form and a header.");
  assert.equal(whatItShows(parts("nav", "form", "form.small", "footer")), "It shows a menu, 2 forms and a footer.");
  assert.equal(whatItShows(parts("div#logo", "header", 'section "Our bread"', "footer", "nav")), 'It shows 5 parts, such as a section called "Our bread" and a menu.');
  assert.equal(whatItShows(parts("main", "div#wrapper")), 'It shows the main part and a part called "wrapper".');
  const asked = parts("nav", 'form "Pay"', "div#logo", "footer", "header");
  assert.equal(whatItShows(asked, [asked[2]]), 'It shows 5 parts, such as a part called "logo" and a form called "Pay".');
});

test("an answer tells what a page shows, and then what its code holds", async () => {
  const map = await mapOf({
    "login.html": `<body>\n<nav class="navbar">\n</nav>\n<form id="login-form">\n</form>\n</body>\n`,
    "cart.vue": `<template>\n  <form class="w-full">\n  </form>\n</template>\n<script>\nexport function wobble() {}\nexport function spin() {}\n</script>\n`,
    "search.html": `<body>\n<header>\n</header>\n<nav>\n</nav>\n<form id="search-site">\n</form>\n<footer>\n</footer>\n</body>\n`,
  });
  const stop = (question: string) => answerBySearch(map, question).stops[0];
  assert.match(stop("Where is the login?").caption, /It shows a form called "login" and a menu\./);
  assert.match(stop("Where is the cart?").caption, /It shows a form\. Its code holds wobble and spin\./);
  const { caption, path } = stop("Where is the search form?");
  assert.match(caption, /Look at the form called "search" on line 6\./);
  // "Look inside" opens that form.
  assert.equal(pieceInCaption(caption, map.files.find((f) => f.path === path)!)?.name, "form#search-site");
});

test("the names of parts are read in a moment, whatever they look like", () => {
  const strange = [`form#${"a-".repeat(30_000)}`, `section "${" a".repeat(30_000)}"`, `div#${"A".repeat(60_000)}`, `nav${" ".repeat(60_000)}`];
  const took = quickest(300, () => () => whatItShows(parts(...strange)));
  assert.ok(took < 300, `${took} ms`);
});
