// "How does logging in work?" is about people who log in. A lot of code has "sign" or "session" in it, and no login.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isSupporting } from "../lib/files.ts";
import { answerBySearch, suggestQuestions } from "../lib/local-answer.ts";
import { relevantFiles, wordsIn } from "../lib/relevant.ts";
import { nameOfFile } from "../lib/words.ts";
import { mapOf, quickest } from "./helpers.ts";

const QUESTION = "How does logging in work?", NO_LOGIN = "No file or function on this map is named after logging in, so there may be no login here.";
type Files = Parameters<typeof mapOf>[0];
const ask = async (files: Files, question = QUESTION) => answerBySearch(await mapOf(files), question);
const names = async (files: Files, question = QUESTION) => (await ask(files, question)).stops.map((s) => s.path.split("/").pop()).sort();

const game = {
  "bot/auction.py": "class AuctionSession:\n    def start(self):\n        pass\n\ndef http_session():\n    pass\n",
  "bot/accounts.py": "def account_total():\n    return 1\n",
  "bot/birthday.py": "def zodiac_sign(day):\n    return day\n",
  "bot/shape.py": "def signed_power(number):\n    return number\n\ndef get_signing_secret():\n    return 1\n",
};

test("a project without a login says so, whatever is signed in it", async () => {
  const { stops, text, diagram } = await ask(game);
  assert.deepEqual([stops, diagram], [[], null]);
  assert.equal(text, NO_LOGIN);
  assert.equal((await ask(game, "Is there a login?")).text, NO_LOGIN);
  assert.ok(!suggestQuestions(await mapOf(game)).includes(QUESTION));
});

test("signing in is logging in, however it's written", async () => {
  const ways: Files = {
    "src/SignInScreen.tsx": "export function SignInScreen() { return <form />; }\n",
    "src/sign-up.ts": "export function welcome() {}\n",
    "src/door.ts": "export function signInWithGoogle() {}\n",
    "src/desk.py": "def user_sign_in():\n    pass\n",
    "src/shape.ts": "export function signedPower() {}\nexport const signUpdate = () => 1;\nexport function designInk() {}\n",
  };
  for (const question of [QUESTION, "How do I sign up?", "Where do people sign in?"]) assert.deepEqual(relevantFiles(await mapOf(ways), question).map((m) => m.file.path).sort(), ["src/SignInScreen.tsx", "src/desk.py", "src/door.ts", "src/sign-up.ts"]);
  for (const [name, word] of [["signIn", "signin"], ["SIGN_UP", "signup"], ["sign-out", "signout"], ["signedIn", "signin"], ["SignOnPage", "signin"], ["userSignsIn", "signin"], ["logIn", "login"], ["LogOnModel", "login"], ["LogOn", "login"], ["log_out", "logout"], ["LoggingOut", "logout"]]) assert.ok(wordsIn(name).includes(word), name);
  for (const name of ["signInk", "signUpdate", "designIn", "signOnly", "logInfo", "log_input", "catalogIn", "logOutput", "isLoggedIn", "logOnError", "log_on_save"]) assert.ok(!wordsIn(name).some((w) => /^(sign|log)(in|up|out)$/.test(w)), name);
});

test("with a login in the project, a session has to do with it", async () => {
  const site = { ...game, "web/login.php": "<?php\nfunction check_login() {}\n", "web/session.php": "<?php\nfunction open_it() {}\n" };
  const shown = relevantFiles(await mapOf(site), QUESTION).map((m) => nameOfFile(m.file.path));
  assert.equal(shown[0], "login.php");
  assert.ok(shown.includes("session.php"), shown.join());
  assert.ok(!shown.includes("birthday.py") && !shown.includes("shape.py"), shown.join());
});

test("a folder for logging in says so too, when its files don't", async () => {
  for (const folder of ["auth", "src/login"]) {
    const shown = await names({ ...game, [`${folder}/session.ts`]: "export function open() {}\n", "src/main.ts": "export function main() {}\n" });
    assert.ok(shown.includes("session.ts") && !shown.includes("birthday.py"), `${folder}: ${shown}`);
  }
});

test("a question about a session, an account or a signature gets its own answer", async () => {
  assert.deepEqual(await names(game, "How does a session start?"), ["auction.py"]);
  assert.deepEqual(await names(game, "How are accounts counted?"), ["accounts.py"]);
  assert.ok((await names(game, "How is a number signed?")).includes("shape.py"));
});

// Parts of a page that only look nice, in a folder for logging in and named after it.
const nice = Object.fromEntries(["Icon", "Title", "Badge", "Field", "Banner", "Button"].map((part) => [`web/auth/Auth${part}.tsx`, `export function Auth${part}() {\n  return <b />;\n}\nexport const auth${part}Size = () => 1;\n`]));

test("the function that logs someone in is in the answer, whatever its file is called", async () => {
  for (const name of ["login", "logIn", "signIn", "sign_in", "authenticate", "handleLogin", "postLogin", "loginUser", "signInWithGoogle", "Login"]) {
    const shown = await names({ ...nice, "web/auth/LoginPage.tsx": "export function LoginPage() {\n  return <form />;\n}\n", "server/users.ts": `export function ${name}() {}\nexport function nothing() {}\n` });
    assert.ok(shown.includes("LoginPage.tsx") && shown.includes("users.ts"), `${name}: ${shown}`);
  }
});

test("a part of the screen in Vue counts by its name, and \"authenticate\" only in a file about people", async () => {
  const page = { ...nice, "web/auth/LoginPage.tsx": "export function LoginPage() {\n  return <form />;\n}\n" }, code = "export function authenticate() {}\n";
  assert.ok((await names({ ...page, "web/people/UserSignIn.vue": "<template><form /></template>\n<script setup>\nconst server = 1\n</script>\n" })).includes("UserSignIn.vue"));
  assert.ok((await names({ ...page, "server/users.ts": code })).includes("users.ts"));
  const shown = await names({ ...page, "server/mqtt.ts": code });
  assert.ok(!shown.includes("mqtt.ts"), String(shown));
});

test("a function that only looks who is logged in, or that logs out, doesn't come forward", async () => {
  for (const name of ["isSignedIn", "getLogin", "loginCount", "logout", "signInk"]) {
    const shown = await names({ ...nice, "web/auth/LoginPage.tsx": "export function LoginPage() {\n  return <form />;\n}\n", "server/people.ts": `export function ${name}() {}\nexport function nothing() {}\n` });
    assert.ok(!shown.includes("people.ts"), `${name}: ${shown}`);
  }
  // Signing up is something else than signing in.
  const shop = { "web/SignUpPage.tsx": "export function SignUpPage() {\n  return <form />;\n}\n", "server/people.ts": "export function login() {}\n", "server/members.ts": "export function signUp() {}\n" };
  const [first] = relevantFiles(await mapOf(shop), "How does signing up work?");
  assert.equal(first.file.path, "web/SignUpPage.tsx");
});

test("what helps Cypress to test a page is no login, and doesn't save anything", async () => {
  const site = { "app/login.ts": "export function login() {}\n", "app/people.server.ts": "export function savePerson() {}\n", "cypress/support/commands.ts": "export function login() {}\n", "cypress/support/delete-user.ts": "export function savePerson() {}\n" };
  assert.deepEqual(await names(site), ["login.ts"]);
  assert.ok(isSupporting("cypress/support/commands.ts") && !isSupporting("src/cypressRunner.ts"));
});

test("finding such words stays quick with strange names", () => {
  for (const name of ["sign".repeat(5000), "sign-".repeat(4000), "signed_".repeat(3000), "log_on_".repeat(3000), "SignIn".repeat(3000)]) {
    const time = quickest(150, () => () => wordsIn(name));
    assert.ok(time < 150, `${name.slice(0, 12)} ${time} ms`);
  }
});
