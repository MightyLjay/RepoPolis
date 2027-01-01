// "How is data saved?" leads to the database and the code around it, in every kind of project.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, suggestQuestions } from "../lib/local-answer.ts";
import { savingFiles } from "../lib/saving.ts";
import { mapOf, quickest } from "./helpers.ts";

const asks = "How is data saved?";
type Files = Parameters<typeof mapOf>[0];
const answer = async (files: Files, question = asks) => answerBySearch(await mapOf(files), question);
const names = async (files: Files, question = asks) => (await answer(files, question)).stops.map((s) => s.path.split("/").pop()).sort();

const shop = {
  "server/index.js": 'import express from "express";\nimport connect from "./config/db.js";\nimport Order from "./models/Order.js";\nconnect();\nexpress().listen(3000);\n',
  "server/config/db.js": 'import mongoose from "mongoose";\nexport default function connect() { return mongoose.connect("shop"); }\n',
  "server/models/Order.js": 'import mongoose from "mongoose";\nconst order = new mongoose.Schema({ total: Number });\nexport default mongoose.model("Order", order);\n',
  "client/src/store.js": 'import { configureStore } from "@reduxjs/toolkit";\nexport const store = configureStore({ reducer: {} });\nexport const saveStore = () => store;\n',
  "client/src/fetch-data.js": "export const fetchData = () => 1;\nexport const storeData = () => 2;\n",
  "server/seeder.js": 'import mongoose from "mongoose";\nexport const importData = () => mongoose;\n',
};

test("a question about saving leads to the database, and not to what a page keeps in memory", async () => {
  const { stops, text } = await answer(shop);
  const paths = stops.map((s) => s.path);
  assert.ok(paths.includes("server/config/db.js") && paths.includes("server/models/Order.js"), paths.join());
  assert.deepEqual(paths.filter((path) => path.startsWith("client/")), []);
  assert.match(stops.find((s) => s.path.endsWith("db.js"))!.caption, /^It connects the code to the database\. /);
  assert.match(stops.find((s) => s.path.endsWith("Order.js"))!.caption, /^It describes what the data looks like: order\. (?!It describes)/, "and not twice");
  assert.match(text, /^\d files here have to do with saving data\. /);
  assert.ok(suggestQuestions(await mapOf(shop)).includes(asks));
});

test("the same goes for Java, Python, PHP, C#, Ruby and Go", async () => {
  const java = {
    "src/shop/Owner.java": "package shop;\nimport jakarta.persistence.Entity;\n@Entity\npublic class Owner { String name; }\n",
    "src/shop/OwnerRepository.java": "package shop;\nimport org.springframework.data.repository.Repository;\npublic interface OwnerRepository extends Repository<Owner, Integer> { Owner findById(int id); }\n",
    "src/shop/DataFormat.java": "package shop;\npublic class DataFormat { void storeFormat() {} }\n",
  };
  const { stops } = await answer(java);
  assert.deepEqual(stops.map((s) => s.caption.split(".")[0]).sort(), ["It describes what the data looks like", "It reads and writes the data"]);
  assert.deepEqual(await names({ "shop/models.py": "from django.db import models\nclass Pie(models.Model):\n    pass\n", "shop/data_format.py": "def save_format():\n    pass\n" }), ["models.py"]);
  assert.deepEqual(await names({ "app/Models/Pie.php": "<?php\nnamespace App\\Models;\nclass Pie { function slices() {} }\n", "app/DataFormat.php": "<?php\nclass DataFormat { function save() {} }\n" }), ["Pie.php"]);
  assert.deepEqual(await names({ "Data/ShopContext.cs": "namespace Shop;\npublic class ShopContext { void Load() {} }\n", "Models/PieRepository.cs": "namespace Shop;\npublic class PieRepository { void Add() {} }\n", "TransferData.cs": "namespace Shop;\npublic class TransferData { int request; }\n" }), ["PieRepository.cs", "ShopContext.cs"]);
  assert.deepEqual(await names({ "app/models/pie.rb": "class Pie\n  def slices\n  end\nend\n", "lib/data_format.rb": "class DataFormat\n  def save\n  end\nend\n" }), ["pie.rb"]);
  assert.deepEqual(await names({ "store/pies.go": 'package store\n\nimport "database/sql"\n\nfunc Pies(db *sql.DB) {}\n', "format/data.go": "package format\n\nfunc Data() {}\n" }), ["pies.go"]);
});

test("a page in plain PHP says which table it writes in", async () => {
  const { stops } = await answer({
    "config.php": '<?php\n$conn = mysqli_connect("localhost", "root", "", "school");\n',
    "add-course.php": '<?php\ninclude "config.php";\n$name = $_POST["name"];\nmysqli_query($conn, "INSERT INTO course (name) VALUES (\'$name\')");\n',
    "index.php": "<?php include 'config.php'; ?>\n<html><body><h1>School</h1><a href='add-course.php'>Add</a></body></html>\n",
  });
  assert.match(stops.find((s) => s.path === "add-course.php")!.caption, /^It adds to the table course\. /);
  assert.match(stops.find((s) => s.path === "config.php")!.caption, /^It connects the code to the database\. /);
});

test("Firebase and Appwrite keep data too, and a date from java.sql isn't a database", async () => {
  const draw = { "src/Saved.jsx": "export function Saved() { return <p>saved</p>; }\n", "src/format.js": "export function formatData() {}\n" };
  assert.deepEqual(await names({ ...draw, "src/posts.js": 'import { addDoc, collection } from "firebase/firestore";\nexport function createPost() { addDoc(collection()); }\n', "src/auth.js": 'import { signInWithPopup } from "firebase/auth";\nexport function enter() { signInWithPopup(); }\n' }), ["posts.js"]);
  assert.deepEqual(await names({ ...draw, "src/api.js": 'import { Databases } from "appwrite";\nexport function createPost() { new Databases(); }\n' }), ["api.js"]);
  const lesson = { "src/Main.java": "import java.sql.Struct;\nimport java.util.Arrays;\npublic class Main { void run() {} }\n", "src/Pie.java": "import java.sql.Date;\npublic class Pie { Date baked; }\n" };
  assert.ok(!suggestQuestions(await mapOf(lesson)).includes(asks));
  assert.ok(suggestQuestions(await mapOf({ ...lesson, "src/Store.java": "import java.sql.*;\npublic class Store { Connection open() { return null; } }\n" })).includes(asks));
});

test("a shop with a store, or a page that only remembers, doesn't get the question", async () => {
  const other = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`src/part${i}.js`, `export const draw${i} = () => ${i};\n`]));
  const theme = { ...other, "sections/store-availability.js": "export const showStore = () => 1;\n", "src/store.js": "export const store = {};\nexport const useStore = () => store;\n", "src/repository.js": "export const repository = () => 1;\n" };
  assert.ok(!suggestQuestions(await mapOf(theme)).includes(asks));
  // A game without a database still gets it for its saved games.
  const game = { "Save/save_game.py": "def save_game():\n    pass\n\ndef load_game():\n    pass\n", "player.py": "def jump():\n    pass\n" };
  assert.ok(suggestQuestions(await mapOf(game)).includes(asks));
  assert.deepEqual(await names(game), ["save_game.py"]);
});

test("a question about one thing that's saved is about that thing", async () => {
  const files = { ...shop, "server/orders/saveOrder.js": 'import Order from "../models/Order.js";\nexport const saveOrder = () => new Order().save();\n' };
  const { stops, text } = await answer(files, "How is an order saved?");
  assert.ok(stops.some((s) => s.path.endsWith("saveOrder.js")), stops.map((s) => s.path).join());
  assert.doesNotMatch(text, /saving data/);
});

test("finding what saves data stays quick with strange names", async () => {
  const map = await mapOf(shop);
  const file = map.files.find((f) => f.path.endsWith("db.js"))!;
  const strange = ["connect db ".repeat(9_000), "_populate".repeat(11_000), "Repository".repeat(10_000), "db_".repeat(33_000), "A".repeat(100_000)];
  const files = ["js", "java", "cs", "py"].flatMap((ending) => strange.map((name) => ({ ...file, path: `${name}.${ending}`, external: [name, `mongoose/${name}`] })));
  assert.ok(quickest(600, () => () => savingFiles({ ...map, files })) < 600);
});
