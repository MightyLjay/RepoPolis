// Not everything that's written like a page is one: an email, the page for when something goes wrong, or what one part of the screen shows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openingWords } from "../lib/opening.ts";
import { purposesOf } from "../lib/purpose.ts";
import { showingOf } from "../lib/showing.ts";
import { mapOf } from "./helpers.ts";

type Files = Parameters<typeof mapOf>[0];
async function says(files: Files) {
  const purposes = purposesOf(await mapOf(files));
  return (path: string) => purposes.get(path)?.text;
}

test("the page for when something goes wrong says so, in every kind of site", async () => {
  const of = await says({
    "templates/404.html": "{% extends 'base.html' %}\n<h1>Not here</h1>\n",
    "templates/403.html": "<h1>No</h1>\n",
    "templates/500.html": "<title>Oh no</title>\n<h1>Sorry</h1>\n",
    "views/error.ejs": "<h1><%= message %></h1>\n",
    "views/errors.ejs": "<ul></ul>\n",
    "src/NotFound.jsx": "export default function NotFound() { return <h1>Not here</h1>; }\n",
    "src/ErrorPage.jsx": "export default function ErrorPage() { return <h1>Sorry</h1>; }\n",
    "src/form/Error.jsx": "export default function Error({ text }) { return <b>{text}</b>; }\n",
    "src/cards/NotFound.jsx": "export default function NotFound() { return <b>Nothing</b>; }\n",
  });
  const notThere = "What visitors see when a page doesn't exist.", wentWrong = "What visitors see when something goes wrong.";
  assert.equal(of("templates/404.html"), notThere);
  assert.equal(of("templates/403.html"), "What visitors see when they may not open a page.");
  assert.equal(of("templates/500.html"), wentWrong);
  assert.equal(of("views/error.ejs"), wentWrong);
  assert.equal(of("views/errors.ejs"), "A template for a page: errors.");
  assert.equal(of("src/NotFound.jsx"), notThere);
  assert.equal(of("src/ErrorPage.jsx"), wentWrong);
  assert.equal(of("src/form/Error.jsx"), "Draws a part of the screen: error.", "this can be one red line under a form");
  assert.equal(of("src/cards/NotFound.jsx"), "Draws a part of the screen: not found.");
});

test("an email isn't a page, and doesn't come in an answer about pages", async () => {
  const files = {
    "app/templates/email/welcome.html": "<p>Hello {{ name }}</p>\n",
    "app/templates/email/change_email.txt": "Change your address here\n",
    "app/templates/email/welcome_subject.txt": "Welcome to the shop\n",
    "src/main/resources/templates/mail/activationEmail.html": "<p>Hello</p>\n",
    "app/views/admin/mails/edit.html": "<form></form>\n",
    "app/templates/home.html": "<h1>Shop</h1>\n",
  };
  const of = await says(files), map = await mapOf(files);
  assert.equal(of("app/templates/email/welcome.html"), "An email that gets sent: welcome.");
  assert.equal(of("app/templates/email/change_email.txt"), "An email that gets sent: change email.");
  assert.equal(of("app/templates/email/welcome_subject.txt"), "The subject line of an email: welcome.");
  assert.equal(of("src/main/resources/templates/mail/activationEmail.html"), "An email that gets sent: activation.");
  assert.doesNotMatch(of("app/views/admin/mails/edit.html")!, /gets sent/, "here someone writes one");
  const shown = (path: string) => showingOf(map.files.find((f) => f.path === path)!);
  assert.equal(shown("app/templates/email/welcome.html"), undefined);
  assert.equal(shown("app/templates/home.html")?.does, "It's a page.");
});

test("the HTML of an Angular part belongs to that part, and src/app.html of a SvelteKit site goes around every page", async () => {
  const of = await says({
    "web/app/todo.component.ts": 'import { Component } from "@angular/core";\n@Component({ templateUrl: "./todo.component.html" })\nexport class TodoComponent {}\n',
    "web/app/todo.component.html": "<ul></ul>\n",
    "web/app/help.html": "<h1>Help</h1>\n",
    "site/src/app.html": "<html><body>%sveltekit.body%</body></html>\n",
  });
  assert.equal(of("web/app/todo.component.html"), "What todo.component.ts shows on the screen.");
  assert.equal(of("web/app/help.html"), "A page: help.");
  assert.equal(of("site/src/app.html"), "The layout around the pages: what they all have in common.");
});

test("a title with a gap that's filled in later isn't shown as the title", () => {
  const title = (path: string, written: string) => openingWords(path, `<html><head><title>${written}</title></head></html>`);
  for (const gap of ["<%= title %>", "Edit <%= pet.name %>", "%VITE_APP_NAME%", '@ViewData["Title"] - Shop', "<?= $title ?>", "{{ title }}"]) assert.equal(title("views/a.html", gap), undefined, gap);
  assert.equal(title("views/a.html", "100% cotton shirts & more @ the shop"), "100% cotton shirts & more @ the shop");
  assert.equal(openingWords("docs/errors.md", "# Class not fully defined {#class-not-fully-defined}\n\nText.\n"), "Class not fully defined");
  assert.equal(openingWords("docs/first-steps.md", "# First Steps { #first-steps }\n\nText.\n"), "First Steps");
  assert.equal(openingWords("docs/rules.md", "# Write { #id } after a title\n\nText.\n"), "Write { #id } after a title");
});
