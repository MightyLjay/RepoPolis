import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, suggestQuestions } from "../lib/local-answer.ts";
import { mapOf, quickest } from "./helpers.ts";

test("a small project gets questions about what it does itself", async () => {
  const hospital = await mapOf({
    "hospital.py": ["add_patient", "load_patients", "delete_patient", "update_doctor", "load_doctors", "generate_bill", "clear_form", "get_cursor", "run"].map((name) => `def ${name}(self):\n    a = 1\n    return a\n`).join("\n\n"),
  });
  const questions = suggestQuestions(hospital);
  assert.deepEqual(questions, ["How is a patient added?", "How is a doctor updated?", "How is a bill generated?"]);
  // Each of them leads to the function that it was made from.
  for (const [i, name] of ["add_patient", "update_doctor", "generate_bill"].entries()) assert.match(answerBySearch(hospital, questions[i]).stops[0].caption, new RegExp(`Look at ${name} on line`));
});

test("questions also come from classes and pages that are called after what they do", async () => {
  const window = (name: string) => `public class ${name} extends JFrame {\n  public ${name}() { initComponents(); }\n  private void initComponents() { }\n}\n`;
  const library = await mapOf({ "src/AddBook.java": window("AddBook"), "src/ReturnBook.java": window("ReturnBook"), "src/Home.java": window("Home") });
  assert.deepEqual(suggestQuestions(library).sort(), ["How is a book added?", "How is a book returned?"]);

  const site = await mapOf({ "index.php": "<?php include 'db.php'; ?>\n<h1>Students</h1>\n", "delete_student.php": "<?php include 'db.php'; mysqli_query($con, 'DELETE FROM students'); ?>\n", "db.php": "<?php $con = mysqli_connect('localhost'); ?>\n" });
  assert.ok(suggestQuestions(site).includes("How is a student deleted?"), suggestQuestions(site).join(" "));

  // In C, the names often start with the same word.
  const editor = await mapOf({ "kilo.c": ["editorMoveCursor", "editorRefreshScreen", "editorFree", "editorInsertChar", "main"].map((name) => `void ${name}(int key) {\n  key++;\n}\n`).join("\n") });
  assert.deepEqual(suggestQuestions(editor).sort(), ["How is the cursor moved?", "How is the screen refreshed?"]);
});

test("a name that makes no good question gives none", async () => {
  const names = ["check_sorted", "add_btn", "update", "move_left", "load_tmp", "draw_xyz", "handle_click", "read_int", "insert_stu", "set_color", "open_add_window", "draw_bombing", "move_back", "remove_front", "insert_after", "plot_tree_interactive"];
  const small = await mapOf({ "tools.py": names.map((name) => `def ${name}():\n    return 1\n`).join("\n") });
  assert.deepEqual(suggestQuestions(small), []);
});

test("a part of the screen that's called after a thing isn't something you do", async () => {
  const site = { "src/IssueCard.js": "export function IssueCard() {\n  return <p>1</p>;\n}\n", "src/LikeCounter.jsx": "export default function LikeCounter() {\n  return <p>1</p>;\n}\n", "src/store.js": "export function addPatient() {}\n" };
  assert.deepEqual(suggestQuestions(await mapOf(site)), ["How is a patient added?"]);
  // A bank does issue a card.
  assert.deepEqual(suggestQuestions(await mapOf({ "bank.py": "def issue_card():\n    return 1\n" })), ["How is a card issued?"]);
});

test("a question with a tour of several places comes before one that leads to a single file", async () => {
  const bank = {
    "app/errors.ts": "export function showErrors() {}\nexport class TooLittleError {}\n",
    "app/payment.ts": 'import { payNow } from "./pay-by-card.ts";\nexport function startPayment() { payNow(); }\n',
    "app/pay-by-card.ts": 'import { checkout } from "./checkout.ts";\nexport function payNow() { checkout(); }\n',
    "app/checkout.ts": "export function checkout() {}\n",
    ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`app/part${i}.ts`, `export function part${i}() {}\n`])),
  };
  assert.deepEqual(suggestQuestions(await mapOf(bank)).slice(0, 2), ["How are payments handled?", "How are errors handled?"]);
});

test("a project isn't asked about something that only shares a word with it", async () => {
  const others = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`sorts/sort_${i}.py`, `def sort_${i}():\n    return ${i}\n`]));
  const asked = async (files: Record<string, string>) => suggestQuestions(await mapOf({ ...others, ...files }), 11).join(" ");
  // A session with a database isn't a login, a page rank isn't a page, and some libraries only read SQL.
  assert.doesNotMatch(await asked({ "orm/session.py": "class Session:\n    def exec(self):\n        pass\n" }), /logging in/);
  const inMemory = Object.fromEntries(["rank", "table", "fault"].map((name) => [`memory/page_${name}.py`, `def page_${name}():\n    return 1\n\ndef next_page():\n    return 2\n`]));
  assert.doesNotMatch(await asked({ ...inMemory, "games/window.py": "import tkinter as tk\nclass Board(tk.Tk):\n    def draw(self):\n        pass\n" }), /pages/);
  assert.doesNotMatch(await asked({ "sql/dates.py": "def read_sql():\n    return 1\n", "sql/times.py": "def sql_time():\n    return 1\n" }), /data saved/);
});

test("a project that the usual questions fit keeps them, and a game isn't asked about its pages", async () => {
  const shop = { "src/login.ts": "export function login() {}\n", "src/checkout/payment.ts": "export function pay() {}\n", "src/cache.ts": "export function readCache() {}\n", "src/products.ts": "export function addProduct() {}\nexport function sortProducts() {}\n" };
  assert.deepEqual(suggestQuestions(await mapOf(shop)).sort(), ["How are payments handled?", "How does caching work?", "How does logging in work?"]);

  const game = { "project.godot": '[application]\nrun/main_scene="res://main.tscn"\n', "main.tscn": '[gd_scene format=3]\n[ext_resource type="Script" path="res://view.gd" id="1"]\n', "view.gd": "extends Node3D\n\nfunc zoom():\n\tpass\n\nfunc spawn_enemy():\n\tpass\n" };
  assert.deepEqual(suggestQuestions(await mapOf(game)), ["How is an enemy spawned?"]);
});

test("a question about adding something finds the function that adds it", async () => {
  const blog = await mapOf({
    "src/post.ts": "export function addComment() {}\nexport function title() {}\nexport function body() {}\n",
    "src/comment.ts": "export function text() {}\nexport function filterWords() {}\nexport function likes() {}\n",
    "src/commands/add-user.ts": "export function addUser() {}\n",
    "src/pages/create-account.ts": "export function form() {}\n",
    "src/pages/create-post.ts": "export function editor() {}\n",
    "src/user.ts": "export function age() {}\n",
    "src/sorted.ts": "export function orderedList() {}\n",
  });
  const found = (question: string) => answerBySearch(blog, question).stops.map((s) => s.path);
  for (const question of ["How is a comment added?", "How do you add a comment?", "How does adding comments work?"]) {
    const { stops } = answerBySearch(blog, question);
    assert.ok(stops.some((s) => s.path === "src/post.ts" && /^Found by "(comments?", "add(ed|ing)?|add(ed|ing)?", "comments?)"\. Look at addComment on line 1\./.test(s.caption)), `${question} ${JSON.stringify(stops)}`);
    // It adds something else.
    assert.ok(!stops.some((s) => s.path === "src/commands/add-user.ts"), question);
  }
  assert.match(answerBySearch(blog, "How are words filtered?").stops[0].caption, /filterWords/);
  assert.deepEqual(found("How is a user created?").filter((path) => path.includes("create")), ["src/pages/create-account.ts"]);
  // A list in order is nothing that you pay for.
  assert.ok(!found("How does paying work?").includes("src/sorted.ts"));
});

test("finding questions in a big project is quick", async () => {
  const verbs = ["add", "load", "remove", "update", "print"], files: Record<string, string> = {};
  for (let f = 0; f < 300; f++) files[`src/part${f}.py`] = Array.from({ length: 30 }, (_, i) => `def ${verbs[i % 5]}_${"abcdefghij"[f % 10]}onster${"klmnop"[i % 6]}e():\n    return ${i}\n`).join("\n");
  const map = await mapOf(files);
  // A copy each time, because the words of a map are only looked up once.
  const time = quickest(400, () => { const copy = { ...map }; return () => suggestQuestions(copy); });
  assert.ok(time < 400, `took ${time} ms`);
});
