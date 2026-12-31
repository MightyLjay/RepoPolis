import assert from "node:assert/strict";
import { test } from "node:test";
import { isTest } from "../lib/files.ts";
import { answerBySearch, highlightsTour, suggestQuestions } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { relevantFiles } from "../lib/relevant.ts";
import { mapOf, quickest, roadsFrom } from "./helpers.ts";

const start = '<?php include "includes/load.php"; ?>\n<?php include "layouts/header.php"; ?>\n';
const page = (body: string) => `${start}<div class="row">\n${body}\n</div>\n<?php include "layouts/footer.php"; ?>\n`;

/** A small shop in plain PHP, as many students make one: no toolkit, and hardly a function with a name. */
const SHOP = {
  "README.md": "# Stock\n\nKeep track of what's in the shop.\n",
  "index.php": page('<form method="post" action="auth.php">\n<input name="username">\n<input type="password" name="password">\n<button>Login</button>\n</form>'),
  "auth.php": '<?php\ninclude "includes/load.php";\n$name = $_POST["username"];\nif (check($name, $_POST["password"])) { header("Location: home.php"); } else { header("Location: index.php"); }\n',
  "home.php": page("<h1>Welcome</h1>"),
  "users.php": page('<table><tr><td><a href="delete_user.php?id=1">Remove</a></td></tr></table>'),
  "add_user.php": page('<?php if (isset($_POST["add"])) { $db->query("INSERT INTO tbl_users (name) VALUES (\'$name\')"); } ?>\n<form method="post"><input name="name"><input type="password" name="password"><button>Add</button></form>'),
  "change_password.php": page('<?php $db->query("UPDATE `users` SET password=\'$new\'"); // INSERT INTO logs ?>\n<form method="post"><input type="password" name="old"><input type="password" name="new"></form>'),
  "add_group.php": page('<?php $db->query("INSERT INTO user_groups (name) VALUES (1)"); ?>\n<form method="post"><input name="name"></form>'),
  "delete_user.php": '<?php\ninclude "includes/load.php";\n$db->query("DELETE FROM users WHERE id=" . (int) $_GET["id"]);\nheader("Location: users.php");\n',
  "logout.php": '<?php\nsession_start();\nsession_destroy();\nheader("Location: index.php");\n',
  "add_lab_test.php": page('<form method="post"><input name="test"></form>'),
  "includes/load.php": '<?php\n/*-----\n DEFINE SEPERATOR ALIASES\n-----*/\ndefine("SEP", "/");\nrequire "includes/connection.php";\nrequire "includes/functions.php";\nrequire "includes/session.php";\n',
  "includes/connection.php": '<?php\n$db = new mysqli("localhost", "root", "", "shop");\n',
  "includes/session.php": '<?php\nsession_start();\nif (!isset($_SESSION["user"])) { header("location: index.php"); }\n',
  "includes/functions.php": '<?php\nfunction check($name, $password) { return true; }\nfunction button() { ?><a href="#">Go</a><?php }\n',
  "layouts/header.php": '<!DOCTYPE html>\n<html>\n<head><title>Stock</title></head>\n<body>\n<?php include "Menu.php"; ?>\n',
  "layouts/menu.php": '<ul>\n<li><a href="home.php">Home</a></li>\n<li><a href="users.php">Users</a></li>\n<li><a href="add_user.php">New user</a></li>\n<li><a href="gone.php">Gone</a></li>\n</ul>\n',
  "layouts/footer.php": "</div>\n</body>\n</html>\n",
};

const sentences = async (project: Record<string, string> = SHOP) => {
  const purposes = purposesOf(await mapOf(project));
  return (path: string) => purposes.get(path)?.text;
};

test("a page in plain PHP says that it's a page, and what it writes in the database", async () => {
  const says = await sentences();
  assert.equal(says("home.php"), "A page: home.");
  assert.equal(says("add_user.php"), "A page with a form: add user. It adds to the table tbl_users.");
  // What's written in a comment doesn't happen.
  assert.equal(says("change_password.php"), "A page with a form: change password. It changes the table users.");
  assert.equal(says("index.php"), "The first page visitors see, with a form to log in.");
});

test("a part that many pages share isn't called a page", async () => {
  const says = await sentences();
  for (const part of ["header", "menu", "footer"]) assert.equal(says(`layouts/${part}.php`), `A part of a page: ${part}.`);
});

test("a file without a page of its own says what it does", async () => {
  const says = await sentences();
  assert.equal(says("auth.php"), "Answers when a page sends it a form: auth.");
  assert.equal(says("delete_user.php"), "Answers when a page asks for it: delete user. It deletes from the table users.");
  assert.equal(says("logout.php"), "Logs the visitor out.");
  assert.equal(says("includes/connection.php"), "Connects the site to its database.");
  assert.equal(says("includes/session.php"), "Keeps out visitors who aren't logged in.");
  assert.equal(says("includes/load.php"), "Brings together what other files need: connection.php, functions.php and session.php.");
  assert.equal(says("includes/functions.php"), "The code for functions, with check and button."); // it has functions, so it isn't a page
});

test("a page that another file takes in whole is still a page", async () => {
  const says = await sentences({ ...SHOP, "door.php": '<?php include "login.php";\n', "login.php": "<html><body><form></form></body></html>\n" });
  assert.equal(says("login.php"), "A page with a form: login.");
});

test("the links in a menu start at the page that shows it", async () => {
  assert.deepEqual(await roadsFrom("layouts/menu.php", SHOP), ["~add_user.php", "~home.php", "~users.php"]);
  // Every part of the site has a menu of its own, and all of them say "index.php".
  const side = (name: string) => ({
    [`${name}/index.php`]: '<html><body><?php include "parts/menu.php"; ?></body></html>\n',
    [`${name}/list.php`]: '<html><body><?php include "parts/menu.php"; ?></body></html>\n',
    [`${name}/parts/menu.php`]: '<a href="index.php">Start</a>\n<a href="list.php">List</a>\n',
  });
  const twoSides = { "index.php": "<html><body>Hello</body></html>\n", ...side("admin"), ...side("teacher") };
  assert.deepEqual(await roadsFrom("admin/parts/menu.php", twoSides), ["~admin/index.php", "~admin/list.php"]);
  assert.deepEqual(await roadsFrom("teacher/parts/menu.php", twoSides), ["~teacher/index.php", "~teacher/list.php"]);
});

test("a file is found when its name has other capitals, as on Windows", async () => {
  assert.ok((await roadsFrom("layouts/header.php", SHOP)).includes("layouts/menu.php"));
});

test("the first tour starts at the first page, also when another folder has more pages", async () => {
  const more = Object.fromEntries(["a", "b", "c", "d", "e"].map((name) => [`admin/${name}.php`, "<html><body></body></html>\n"]));
  const links = Object.keys(more).map((path) => `<a href="${path.slice(6)}">x</a>`).join("\n");
  const stops = highlightsTour(await mapOf({ ...SHOP, ...more, "admin/index.php": `<html><body>${links}</body></html>\n` })).stops;
  assert.equal(stops[1].path, "index.php");
  assert.match(stops[1].caption, /^The first page visitors see\./);
});

test("a small site in a collection of projects isn't where the collection starts", async () => {
  const site = Object.fromEntries(Object.entries(SHOP).filter(([path]) => path !== "README.md").map(([path, text]) => [`stock/${path}`, text]));
  const programs = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`games/game${i}/Main.java`, `class Main { public static void main(String[] a) { play${i}(); } }\n`]));
  assert.notEqual(highlightsTour(await mapOf({ "README.md": "# Projects\n", ...site, ...programs })).stops[1].path, "stock/index.php");
});

test("a question about logging in leads to the page with that form, and one about adding to the page that adds", async () => {
  const map = await mapOf({ ...SHOP, "css/_login.scss": ".login { color: red }\n", "css/login.css": ".login { color: red }\n" });
  const login = answerBySearch(map, "How does logging in work?").stops.map((s) => s.path);
  assert.ok(login.includes("index.php") && login.includes("auth.php"), login.join(", "));
  assert.ok(!login.includes("css/login.css") || login.indexOf("css/login.css") > login.indexOf("index.php"), login.join(", "));
  const bills = Object.fromEntries(["add", "update", "view"].map((what) => [`${what}_payable_account.php`, page("<h1>Bills</h1>")]));
  assert.ok(answerBySearch(await mapOf({ ...SHOP, ...bills }), "How does logging in work?").stops.every((s) => !s.path.includes("payable")));
  // "add_group.php" writes in the table "user_groups", but that's about groups.
  assert.equal(relevantFiles(map, "How is a user added?")[0].file.path, "add_user.php");
  assert.ok(!relevantFiles(map, "How is a user added?").some((m) => m.words.includes("user") && m.file.path === "add_group.php"));
});

test("a page about tests in a hospital isn't a test", async () => {
  const map = await mapOf(SHOP);
  assert.equal(purposesOf(map).get("add_lab_test.php")?.text, "A page with a form: add lab test.");
  assert.ok(!suggestQuestions(map).includes("How is it tested?"));
  assert.ok(!isTest("admin/add_lab_test.php"));
  assert.ok(isTest("tests/cart_test.php"));
  assert.ok(isTest("cart_test.go") && isTest("cart_test.py"));
});

test("code with classes and functions keeps its own sentence", async () => {
  const says = await sentences({ ...SHOP, "lib/Cart.php": "<?php\nclass Cart {\n  function total() { return 0; }\n  function show() { ?><html><body></body></html><?php }\n}\n" });
  assert.match(says("lib/Cart.php")!, /cart/i);
  assert.doesNotMatch(says("lib/Cart.php")!, /^A page/);
  const tools = await sentences({ ...SHOP, "includes/html.php": "<?php\nfunction top() {\n?>\n<!DOCTYPE html>\n<html>\n<body>\n<?php\n}\nfunction bottom() {\n?>\n</body>\n</html>\n<?php\n}\n" });
  assert.doesNotMatch(tools("includes/html.php")!, /^A page|^A part/);
});

test("reading pages in plain PHP stays quick", async () => {
  const { PartsOfPages } = await import("../lib/php-pages.ts");
  const nasty = ["<?php ".repeat(60_000), "<form ".repeat(60_000), "<?php '" + "\\".repeat(300_000), "<?php delete ".concat("a ".repeat(150_000)), "<?php " + "insert into ".repeat(30_000), "<?php $_SESSION[".repeat(20_000), 'type="password'.repeat(20_000), "<?php " + "!".repeat(300_000)];
  const parts = new PartsOfPages([], undefined as never);
  const file = { path: "a.php", symbols: [] } as never;
  assert.ok(quickest(1500, () => () => nasty.forEach((text) => parts.onTheWeb(file, `<html>${text}`, true))) < 1500);
});
