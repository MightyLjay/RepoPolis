// "Where does the app start?" leads to the file that opens first, in the browser and on the server, and then to what comes after it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { relevantFiles } from "../lib/relevant.ts";
import { asksForStart } from "../lib/starting.ts";
import { mapOf, quickest } from "./helpers.ts";

const part = (name: string, uses = "") => `import React from "react";\n${uses}\nexport default function ${name}() {\n  return <div>${name}</div>;\n}\n`;
/** A shop the way people build it in a course: a page made with React, and a server with Express. */
const SHOP = {
  "README.md": "# Shop\n\nA small shop.\n",
  "frontend/index.html": '<!doctype html>\n<html><head><title>Shop</title></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>\n',
  "frontend/package.json": '{ "name": "frontend" }\n',
  "frontend/src/main.jsx": 'import App from "./App.jsx";\nimport reportWebVitals from "./reportWebVitals.js";\n\nrender(<App />);\nreportWebVitals();\n',
  "frontend/src/reportWebVitals.js": "export default function reportWebVitals() {\n  return 1;\n}\n",
  "frontend/src/App.jsx": part("App", 'import StartButton from "./components/StartButton.jsx";\n'),
  "frontend/src/components/StartButton.jsx": part("StartButton"),
  "frontend/src/api/orders.js": 'export const loadOrders = () => fetch("/api/orders");\n',
  "backend/package.json": '{ "name": "backend" }\n',
  "backend/server.js": 'import express from "express";\nimport orders from "./routes/orders.js";\n\nconst app = express();\napp.use("/api/orders", orders);\napp.listen(3000);\n',
  "backend/routes/orders.js": 'import { Router } from "express";\nimport { listOrders } from "../controllers/orders.js";\n\nconst router = Router();\nrouter.get("/", listOrders);\nexport default router;\n',
  "backend/controllers/orders.js": 'import { startPayment } from "../payments/start.js";\n\nexport function listOrders(req, res) {\n  res.json(startPayment());\n}\n',
  "backend/payments/start.js": "export function startPayment() {\n  return 1;\n}\n",
};
const pathsFor = (map: Awaited<ReturnType<typeof mapOf>>, question: string) => answerBySearch(map, question).stops.map((s) => s.path);

test("an app with a server starts in two places, and the answer follows both", async () => {
  const map = await mapOf(SHOP), { text, stops } = answerBySearch(map, "Where does the app start?");
  assert.equal(text, "It starts in index.html in the browser and in server.js on the server. The other stops show what opens after that.");
  assert.deepEqual(stops.map((s) => s.path), ["frontend/index.html", "frontend/src/main.jsx", "frontend/src/App.jsx", "backend/server.js", "backend/routes/orders.js", "backend/controllers/orders.js"]);
  assert.match(stops[0].caption, /^Judging by its name, the part in the browser starts here\./);
  assert.match(stops[1].caption, /^index\.html leads here\./);
  assert.match(stops[3].caption, /^Judging by its name, the server starts here\./);
  for (const question of ["What's the entry point?", "Which file runs first?", "where does it begin", "How does the program start up?"]) assert.deepEqual(pathsFor(map, question), stops.map((s) => s.path), question);
  // The AI reads the same files.
  assert.deepEqual(relevantFiles(map, "Where does the app start?", 60).map((m) => m.file.path), stops.map((s) => s.path));
  assert.equal(pathsFor(map, "Where does the server start?")[0], "backend/server.js");
  assert.deepEqual(pathsFor(map, "Where does the frontend start?"), ["frontend/index.html", "frontend/src/main.jsx", "frontend/src/App.jsx", "frontend/src/components/StartButton.jsx"]);
});

test("the answer begins where the first tour has its front door", async () => {
  const flutter = await mapOf({
    "pubspec.yaml": "name: shop\ndependencies:\n  flutter:\n    sdk: flutter\n",
    "lib/main.dart": "import 'package:shop/home.dart';\n\nvoid main() {\n  runApp(const Home());\n}\n",
    "lib/home.dart": "class Home extends StatelessWidget {\n  Widget build(BuildContext context) => Scaffold();\n}\n",
    "android/app/src/main/kotlin/com/shop/MainActivity.kt": "package com.shop\n\nclass MainActivity: FlutterActivity()\n",
  });
  const express = await mapOf({ "app.js": 'const express = require("express");\nconst users = require("./routes/index");\nconst app = express();\napp.use(users);\napp.listen(3000);\n', "routes/index.js": 'const router = require("express").Router();\nrouter.get("/", (req, res) => res.send("hi"));\nmodule.exports = router;\n' });
  for (const [map, first, next] of [[flutter, "lib/main.dart", "lib/home.dart"], [express, "app.js", "routes/index.js"]] as const) {
    assert.equal(highlightsTour(map).stops.find((s) => s.title === "The front door")!.path, first);
    assert.deepEqual(pathsFor(map, "Where does the app start?"), [first, next]);
  }
  assert.equal(answerBySearch(express, "Where does the app start?").text, "It starts in app.js. The other stop shows what opens after that.");
});

test('"Where should I start?" gives a first tour', async () => {
  const map = await mapOf(SHOP), tour = highlightsTour(map);
  for (const question of ["Where should I start?", "Where do I start reading?", "Which file should I read first?"]) assert.deepEqual(answerBySearch(map, question), { ...tour, question });
  assert.equal(relevantFiles(map, "Where should I start?", 60)[0].file.path, "README.md");
});

test("a question about one thing that starts isn't about the whole app", async () => {
  const map = await mapOf(SHOP);
  for (const question of ["Where does a payment start?", "How do I start the server?", "Where is the start button?", "How does the timer start?", "Which file starts the download?", "How does the app start a download?"]) assert.equal(asksForStart(map, question), undefined, question);
  assert.equal(pathsFor(map, "Where does a payment start?")[0], "backend/payments/start.js");
  assert.equal(pathsFor(map, "Where is the start button?")[0], "frontend/src/components/StartButton.jsx");
  assert.deepEqual(asksForStart(map, `Where does ${map.repo.name} start?`), { kind: "first" });
});

test("a project without any code of its own still gets an answer", async () => {
  const answer = answerBySearch(await mapOf({ "README.md": "# Links\n\nA list of links.\n" }), "Where does the app start?");
  assert.ok(answer.text.length > 20);
});

test("looking at the question stays quick, whatever someone types", async () => {
  const map = await mapOf({ "README.md": "# x\n" });
  const odd = { ...map, repo: { ...map.repo, name: "a.*(b+)+[" } };
  assert.deepEqual(asksForStart(odd, "Where does a.*(b+)+[ start?"), { kind: "first" });
  const long = [`where does ${"the ".repeat(50_000)}`, `where should i start ${"reading ".repeat(50_000)}`, `what is the ${"main first ".repeat(50_000)}`, "where ".repeat(50_000)];
  assert.ok(quickest(200, () => () => long.forEach((question) => asksForStart(map, question))) < 200);
});
