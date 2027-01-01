// "How does logging in work?" is about people who log in. A lot of code has "sign" or "session" in it, and no login.
import assert from "node:assert/strict";
import { test } from "node:test";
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
  for (const [name, word] of [["signIn", "signin"], ["SIGN_UP", "signup"], ["sign-out", "signout"], ["signedIn", "signin"], ["SignOnPage", "signin"], ["userSignsIn", "signin"]]) assert.ok(wordsIn(name).includes(word), name);
  for (const name of ["signInk", "signUpdate", "designIn", "signOnly"]) assert.ok(!wordsIn(name).some((w) => /^sign(in|up|out)$/.test(w)), name);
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

test("finding such words stays quick with strange names", () => {
  for (const name of ["sign".repeat(5000), "sign-".repeat(4000), "signed_".repeat(3000), "SignIn".repeat(3000)]) {
    const time = quickest(150, () => () => wordsIn(name));
    assert.ok(time < 150, `${name.slice(0, 12)} ${time} ms`);
  }
});
