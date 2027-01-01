// "How are pages shown?" leads to the pages, windows and screens that people see, and to what goes around them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, suggestQuestions } from "../lib/local-answer.ts";
import { showingOf } from "../lib/showing.ts";
import { mapOf, quickest } from "./helpers.ts";

const asks = "How are pages shown?";
const page = (title: string) => `<html><body><h1>${title}</h1></body></html>\n`;
const java = (name: string) => `package shop;\npublic class ${name} {\n  int getPage() { return 1; }\n  int getPageSize() { return 20; }\n}\n`;

const shop = {
  "src/main/java/shop/Pager.java": java("Pager"),
  "src/main/java/shop/PagedResponse.java": java("PagedResponse"),
  "src/main/java/shop/PageResult.java": java("PageResult"),
  "src/main/resources/templates/home.html": page("Shop"),
  "src/main/resources/templates/cart.html": page("Your cart"),
  "src/main/resources/templates/fragments/footer.html": "<footer>Shop</footer>\n",
  "src/main/resources/templates/error.html": page("Something went wrong"),
};

test("a question about pages leads to the pages, and not to page 2 of a long list", async () => {
  const { stops, text } = answerBySearch(await mapOf(shop), asks);
  const names = stops.map((s) => s.path.split("/").pop());
  assert.deepEqual(names.filter((name) => name!.endsWith(".java")), []);
  assert.ok(names.includes("home.html") && names.includes("cart.html"), names.join());
  assert.match(stops.find((s) => s.path.endsWith("home.html"))!.caption, /^It's a page\. /);
  assert.match(stops.find((s) => s.path.endsWith("footer.html"))!.caption, /^It's a part of a page\. /);
  assert.match(text, /^\d files here have to do with what people see\. /);
});

test("a project that only counts the pages of a list doesn't get the question", async () => {
  const lists = { "src/Pager.java": java("Pager"), "src/PagedResponse.java": java("PagedResponse"), "src/PageResult.java": java("PageResult"), "src/Shop.java": "class Shop { void sell() {} }\n" };
  assert.ok(!suggestQuestions(await mapOf(lists)).includes(asks));
});

test("layouts, the pages of an app and the windows of a program count too", async () => {
  const app = await mapOf({
    "src/pages/HomePage.js": 'import Layout from "../components/Layout/Layout";\nexport const HomePage = () => Layout;\n',
    "src/pages/About.js": 'import Layout from "../components/Layout/Layout";\nexport const About = () => Layout;\n',
    "src/components/Layout/Layout.js": "const Layout = () => null;\nexport default Layout;\n",
    "src/hooks/usePagination.js": "export const usePagination = () => 1;\n",
  });
  const { stops } = answerBySearch(app, asks);
  assert.deepEqual(stops.map((s) => s.path.split("/").pop()).sort(), ["About.js", "HomePage.js", "Layout.js"]);
  assert.match(stops.find((s) => s.path.endsWith("Layout.js"))!.caption, /^It goes around other pages\. /);

  const program = await mapOf({
    "ViewMarks.java": "import javax.swing.JFrame;\npublic class ViewMarks extends JFrame { void show() {} }\n",
    "Dashboard.java": "import javax.swing.JFrame;\npublic class Dashboard extends JFrame { void open() {} }\n",
  });
  const windows = answerBySearch(program, asks).stops;
  assert.deepEqual(windows.map((s) => s.path).sort(), ["Dashboard.java", "ViewMarks.java"]);
  assert.match(windows[0].caption, /^It's a window of the app\. /);
});

test("a question that names its page still finds that one first", async () => {
  const map = await mapOf({ ...shop, "src/main/java/shop/CartController.java": "package shop;\npublic class CartController { String cart() { return \"cart\"; } }\n" });
  assert.match(answerBySearch(map, "Where is the cart page?").stops.map((s) => s.path).join(), /cart\.html/);
});

test("telling pages apart stays quick with strange names", async () => {
  const [file] = (await mapOf(shop)).files;
  // No project has more than 30 folders inside each other on the map.
  const names = [`${"page".repeat(20_000)}.js`, `${"views/".repeat(30)}${"x".repeat(50_000)}.js`, `${"Layout".repeat(15_000)}.tsx`, "page_".repeat(18_000), `${"A".repeat(50_000)}.js`, `base_${"a".repeat(50_000)}`];
  assert.ok(quickest(400, () => () => names.map((path) => showingOf({ ...file, path }))) < 400);
});
