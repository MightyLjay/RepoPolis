// "How do I run it?" leads to the readme with the steps, what the project needs first, and the file that starts it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { contextForQuestion } from "../lib/ai/context.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { stepsIn } from "../lib/readme.ts";
import { relevantFiles } from "../lib/relevant.ts";
import { asksToRun } from "../lib/running.ts";
import { mapOf, quickest } from "./helpers.ts";

const README = "# Shop\n\nA small shop.\n\n## Getting started\n\n```\nnpm install\nnpm run dev\n```\n";
/** A shop with a page, a server and a database. "run" is in the names of files that have nothing to do with the question. */
const SHOP = {
  "README.md": README,
  "package.json": '{ "name": "shop", "scripts": { "dev": "node server.js" } }\n',
  ".env.example": "DATABASE_URL=\n",
  ".env": "DATABASE_URL=postgres://me:secret@localhost/shop\n",
  "docker-compose.yml": "services:\n  db:\n    image: postgres\n",
  "server.js": 'const express = require("express");\nconst { runJob } = require("./jobs/run");\nconst app = express();\nrunJob();\napp.listen(3000);\n',
  "jobs/run.js": "exports.runJob = function runJob() {\n  return 1;\n};\n",
  "loadtest/run.mjs": "export function runLoad() {\n  return 1;\n}\n",
  "examples/package.json": '{ "name": "example" }\n',
};
const pathsFor = (map: Awaited<ReturnType<typeof mapOf>>, question: string) => answerBySearch(map, question).stops.map((s) => s.path);

test('"How do I run it?" shows the steps first, then what the project needs and where it starts', async () => {
  const map = await mapOf(SHOP), { text, stops } = answerBySearch(map, "How do I run it?");
  assert.equal(text, "README.md tells you how. The other stops show what you need for it and where it starts.");
  assert.deepEqual(stops.map((s) => s.path), ["README.md", "package.json", ".env.example", "docker-compose.yml", "server.js"]);
  assert.deepEqual(stops.slice(0, 4).map((s) => s.caption), [
    "It has the steps to install or run the project.",
    "It lists the outside packages to install first, and the project's own commands.",
    "Copy it, and fill in your own settings.",
    "With Docker, you can also start it from here.",
  ]);
  for (const question of ["How do I run this project locally?", "how to install", "How do I start the app?", "How do I set this up?", "What do I need to install first?", "Which command starts the app?", "How do I get started?"]) {
    assert.deepEqual(pathsFor(map, question), stops.map((s) => s.path), question);
  }
  // "setup" without an ending is a script, and nothing says what it does.
  const more = await mapOf({ ...SHOP, "docs/setup.md": "# Setup\n", setup: "#!/bin/sh\n" });
  assert.deepEqual(pathsFor(more, "How do I run it?").filter((path) => /setup/.test(path)), ["docs/setup.md"]);
  // These are about something else.
  assert.ok(pathsFor(map, "How do I run a job?").includes("jobs/run.js"));
  assert.equal(answerBySearch(map, "Where does the app start?").text, "It starts in server.js. The other stop shows what opens after that.");
  assert.equal(answerBySearch(map, "Where should I start?").text, highlightsTour(map).text);
});

test("the AI gets the same files, with the part of a long readme that has the steps", async () => {
  const long = `# Shop\n\nA small shop.\n\n${"All about the shop, and why it was made.\n".repeat(400)}\n## Getting started\n\nRun \`npm install\` first.\n`;
  const project: Record<string, string> = { ...SHOP, "README.md": long }, map = await mapOf(project);
  assert.deepEqual(relevantFiles(map, "How do I run it?", 60).map((m) => m.file.path), pathsFor(map, "How do I run it?"));
  const { excerpts } = await contextForQuestion(map, "How do I run it?", async (path) => project[path]);
  const readme = excerpts.find((e) => e.path === "README.md")!.text;
  assert.match(readme, /^# Shop/);
  assert.match(readme, /## Getting started\n\nRun `npm install` first\./);
  assert.ok(readme.length <= 6000);
  assert.ok(!excerpts.some((e) => e.path === ".env"), "a file with real passwords is never sent");
});

test("each kind of project shows what it needs", async () => {
  const flutter = await mapOf({
    "README.md": "# Notes\n\nAn app for notes.\n",
    "pubspec.yaml": "name: notes\n",
    "android/app/build.gradle.kts": "plugins {\n  id(\"com.android.application\")\n}\n",
    "lib/main.dart": "void main() {\n  runApp(const Notes());\n}\n",
  });
  assert.deepEqual(pathsFor(flutter, "How do I run it?"), ["pubspec.yaml", "lib/main.dart"]);
  assert.equal(answerBySearch(flutter, "How do I run it?").text, "No readme here gives the steps. This file shows what it needs, and it starts in main.dart.");

  const php = await mapOf({
    "README.md": "# Clinic\n\n## Installation\n\n1. Copy the folder to htdocs.\n2. Import the database.\n",
    "index.php": '<?php include "db.php"; ?>\n<html><body><h1>Clinic</h1></body></html>\n',
    "db.php": '<?php\n$conn = mysqli_connect("localhost", "root", "", "clinic");\n',
    "database/clinic.sql": "CREATE TABLE patients (id INT);\n",
  });
  assert.deepEqual(pathsFor(php, "How do I install it?"), ["README.md", "database/clinic.sql", "index.php"]);

  const sides = await mapOf({
    "client/package.json": '{ "name": "client" }\n', "client/index.html": '<html><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>\n', "client/src/main.jsx": 'import App from "./App.jsx";\nrender(<App />);\n', "client/src/App.jsx": "export default function App() {\n  return <p>Hi</p>;\n}\n",
    "server/package.json": '{ "name": "server" }\n', "server/index.js": 'const express = require("express");\nconst app = express();\napp.get("/api/hi", (req, res) => res.json(1));\napp.listen(3000);\n',
  });
  assert.deepEqual(pathsFor(sides, "How do I run it?").slice(0, 2).sort(), ["client/package.json", "server/package.json"]);
});

test("nobody runs a library, so its own code is no stop", async () => {
  const library = await mapOf({
    "README.md": "# test\n\nAdds numbers.\n\n## Install\n\n```\nnpm install test\n```\n",
    "package.json": '{ "name": "test" }\n',
    "src/index.ts": "export function add(a: number, b: number) {\n  return a + b;\n}\n",
    "examples/sum.ts": 'import { add } from "../src/index.ts";\nadd(1, 2);\n',
    "test/add.test.ts": 'import { add } from "../src/index.ts";\ntest("adds", () => add(1, 2));\n',
  });
  assert.deepEqual(pathsFor(library, "How do I install it?").slice(0, 2), ["README.md", "package.json"]);
  assert.match(answerBySearch(library, "How do I install it?").text, /^README\.md tells you how\./);
});

test("a readme only promises the steps when it has them", async () => {
  for (const readme of ["# A\n\n## 🚀 Quick Start\n\nOpen it.\n", "# A\n\n**Installation**\n\nCopy it.\n", "A\n=\n\nSetup\n-----\n\nCopy it.\n", "# A\n\n```bash\n$ pip install -r requirements.txt\n```\n", "# A\n\nUse `docker compose up -d` and wait.\n", "# A\n\n```\n./gradlew bootRun\n```\n"]) assert.ok(stepsIn(readme) > 0, readme);
  for (const readme of ["# A\n\nA small app.\n", "# A\n\n## Running tests\n\n```\nnpm test\n```\n", "# A\n\nMake sure to go to the site.\n", "# A\n\n```\nsrc/\n  run.js\n```\n", ""]) assert.equal(stepsIn(readme), -1, readme);
  const without = await mapOf({ ...SHOP, "README.md": "# Shop\n\nA small shop.\n" }), having = await mapOf(SHOP);
  const welcome = (map: typeof having) => [highlightsTour(map).stops[0].caption, purposesOf(map).get("README.md")!.text];
  assert.deepEqual(welcome(having), ["The readme. It says what the project is for and how to run it, so start here.", "Introduces the project: what it is and how to run it. Start here."]);
  assert.deepEqual(welcome(without), ["The readme. It says what the project is for, so start here.", "Introduces the project: what it is. Start here."]);
  assert.equal(pathsFor(without, "How do I run it?")[0], "package.json");
});

test("a strange question or readme can't make it slow", async () => {
  const map = await mapOf(SHOP);
  for (const question of ["how do i run ".repeat(5000), `how do i run ${"the ".repeat(5000)}`, `what do i need ${"to run ".repeat(5000)}`, `how do i start ${"on my ".repeat(5000)}`]) {
    assert.ok(quickest(50, () => () => asksToRun(map, question)) < 50, question.slice(0, 30));
  }
  for (const readme of ["`".repeat(100_000), "**".repeat(50_000), "`npm`".repeat(20_000), "#\n".repeat(50_000), "<h1 ".repeat(25_000), "~~~\n".repeat(25_000)]) {
    assert.ok(quickest(150, () => () => stepsIn(readme)) < 150, readme.slice(0, 8));
  }
});
