// The pages of an app made with React are called pages, in the list and in answers, and names written as one word are read.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageOfApp } from "../lib/files.ts";
import { answerBySearch } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { wordsIn } from "../lib/relevant.ts";
import { showingOf } from "../lib/showing.ts";
import { mapOf, quickest } from "./helpers.ts";

const draws = (name: string, more = "") => `import React from "react";\n\n${more}export default function ${name}() {\n  return <div>${name}</div>;\n}\n`;

/** A blog and a shop, written the way people do in a course. */
const SHOP = {
  "src/App.js": 'import React from "react";\nimport Home from "./pages/index";\nimport Loginpage from "./pages/Loginpage";\nimport CartScreen from "./screens/CartScreen";\nimport Profile from "./views/Profile/index";\n\nexport default function App() {\n  return <><Home /><Loginpage /><CartScreen /><Profile /></>;\n}\n',
  "src/pages/index.js": draws("Home"),
  "src/pages/Loginpage.js": draws("Loginpage"),
  "src/pages/signin.jsx": draws("SignIn"),
  "src/pages/About.jsx": draws("About", "const TeamPhoto = () => <img />;\n\n"),
  "src/pages/home/components/Hero.jsx": draws("Hero"),
  "src/pages/home/OrderCard.jsx": draws("OrderCard"),
  "src/pages/useCart.js": "export function useCart() {\n  return [];\n}\n",
  "src/screens/CartScreen.js": draws("CartScreen"),
  "src/views/Profile/index.js": draws("Profile"),
  "src/components/CheckoutPage.jsx": draws("CheckoutPage"),
  "src/components/FullScreen.jsx": draws("FullScreen"),
  "src/components/NextPage.jsx": draws("NextPage"),
  "src/components/Menu.jsx": draws("Menu"),
};

test("the list calls a page of an app a page, and what stands on it a part of the screen", async () => {
  const says = purposesOf(await mapOf(SHOP)), is = (path: string) => says.get(path)!.text;
  assert.equal(is("src/pages/Loginpage.js"), "A page of the app: login.");
  assert.equal(is("src/pages/signin.jsx"), "A page of the app: sign in.");
  assert.equal(is("src/pages/About.jsx"), "A page of the app: about. It also draws: team photo.");
  assert.equal(is("src/screens/CartScreen.js"), "A page of the app: cart.");
  assert.equal(is("src/views/Profile/index.js"), "A page of the app: profile.");
  assert.equal(is("src/components/CheckoutPage.jsx"), "A page of the app: checkout.");
  for (const path of ["src/pages/home/components/Hero.jsx", "src/pages/home/OrderCard.jsx", "src/components/FullScreen.jsx", "src/components/NextPage.jsx", "src/components/Menu.jsx"]) assert.match(is(path), /^Draws a part of the screen: /, path);
  assert.doesNotMatch(is("src/pages/useCart.js"), /page/);
});

test('"How are pages shown?" calls only the pages a page', async () => {
  const map = await mapOf(SHOP), { stops } = answerBySearch(map, "How are pages shown?"), captions = new Map(stops.map((s) => [s.path, s.caption]));
  assert.match(captions.get("src/pages/index.js")!, /^It's a page/);
  assert.ok(!captions.has("src/pages/useCart.js"));
  const does = (path: string) => showingOf(map.files.find((f) => f.path === path)!)?.does;
  assert.equal(does("src/pages/Loginpage.js"), "It's a page.");
  for (const path of ["src/pages/home/components/Hero.jsx", "src/pages/home/OrderCard.jsx"]) assert.equal(does(path), "It's a part of a page.", path);
  assert.equal(does("src/pages/useCart.js"), undefined);
});

test("names that people write as one word are read as two", async () => {
  const map = await mapOf({ ...SHOP, "admin/checklogin.php": "<?php\nsession_start();\n", "admin/forgotpassword.php": "<?php\n$x = 1;\n" });
  const found = answerBySearch(map, "How does logging in work?").stops.map((s) => s.path);
  for (const path of ["src/pages/Loginpage.js", "admin/checklogin.php"]) assert.ok(found.includes(path), path);
  for (const [name, words] of [["adminlogin", "admin login"], ["addproduct", "add product"], ["studentlist.php", "student list php"], ["UserProfile", "user profil"]]) assert.deepEqual(wordsIn(name), wordsIn(words), name);
  // These are one word, or only look like two.
  for (const word of ["homepage", "checklist", "bookmarks", "showroom", "postal", "username"]) assert.equal(wordsIn(word).length, 1, word);
});

test("accounting isn't about the accounts that people log in with", async () => {
  assert.notDeepEqual(wordsIn("accounting"), wordsIn("accounts"));
  const map = await mapOf({ "src/accounting.ts": "export function accountingFor() {\n  return 1;\n}\n", "src/login.ts": "export function login() {\n  return 1;\n}\n" });
  assert.deepEqual(answerBySearch(map, "How does logging in work?").stops.map((s) => s.path), ["src/login.ts"]);
});

test("looking for pages and joined names stays quick with strange names", () => {
  const strange = [`pages/${"a/".repeat(40_000)}index.js`, `pages/${"index".repeat(30_000)}`, `${"pages/".repeat(30_000)}x`, `pages/${"_".repeat(150_000)}`];
  assert.ok(quickest(200, () => () => strange.forEach(pageOfApp)) < 200);
  const joined = ["add".repeat(50_000), "adminadmin".repeat(15_000), "loginpage ".repeat(15_000)];
  assert.ok(quickest(1_500, () => () => joined.forEach(wordsIn)) < 1_500);
});
