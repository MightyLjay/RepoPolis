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

test("in an app, the files that do the saving come before the screens that show it", async () => {
  const screen = (name: string) => `import 'package:flutter/material.dart';\nimport 'package:cloud_firestore/cloud_firestore.dart';\n\nclass ${name} extends StatelessWidget {\n  Widget build(BuildContext context) {\n    return Scaffold(body: Text('${name}'));\n  }\n  void saveData() {}\n}\n`;
  const service = (name: string) => `import 'package:cloud_firestore/cloud_firestore.dart';\n\nclass ${name}Service {\n  void create${name}() {}\n}\n`;
  const screens = Object.fromEntries(["Cart", "Home", "Saved", "Data", "Detail", "Profile"].map((name) => [`lib/${name.toLowerCase()}_page.dart`, screen(name)]));
  const db = Object.fromEntries(["Category", "Product", "User"].map((name) => [`lib/db/${name.toLowerCase()}.dart`, service(name)]));
  const shown = await names({ ...screens, ...db });
  assert.ok(Object.keys(db).every((path) => shown.includes(path.split("/").pop())), shown.join());
  // When the screens do it all themselves, they are the answer.
  assert.equal((await names(screens)).length, 6);
});

test("a script that someone runs once comes after the code that saves every day", async () => {
  const bot = { "cogs/points.py": "import sqlite3\n\ndef add_points():\n    pass\n", "scripts/backfill_saved_data.py": "import sqlite3\n\ndef save_data():\n    pass\n", "check_db.py": "import sqlite3\n\ndef data():\n    pass\n" };
  const saving = savingFiles(await mapOf(bot));
  assert.ok(saving.get("cogs/points.py")!.tells > saving.get("scripts/backfill_saved_data.py")!.tells);
  assert.ok(saving.get("cogs/points.py")!.tells > saving.get("check_db.py")!.tells);
  assert.equal((await names(bot)).includes("points.py"), true);
  // In plain PHP a form sends its data to "scripts/saveMember.php", and "check_login.php" is part of the site.
  const php = savingFiles(await mapOf({ "connect.php": '<?php\n$conn = mysqli_connect("localhost", "root", "", "gym");\n', "scripts/saveMember.php": '<?php\ninclude "../connect.php";\n$name = $_POST["name"];\nmysqli_query($conn, "INSERT INTO members (name) VALUES (\'$name\')");\n', "check_login.php": '<?php\ninclude "connect.php";\n$name = $_POST["name"];\nmysqli_query($conn, "INSERT INTO visits (name) VALUES (\'$name\')");\n' }));
  assert.equal(php.get("scripts/saveMember.php")!.tells, php.get("check_login.php")!.tells);
  assert.equal(php.get("check_login.php")!.tells, 0.8);
});

test("a small project can keep its data in a file", async () => {
  const inFile = { "server/db.js": 'const fs = require("fs");\nconst path = require("path");\nfunction save(data) { fs.writeFileSync(path.join("db.json"), JSON.stringify(data)); }\nmodule.exports = { save };\n', "src/data/films.js": "export const filmData = [];\nexport const savedData = [];\n" };
  const { stops } = await answer(inFile);
  assert.deepEqual(stops.map((s) => s.path), ["server/db.js"]);
  assert.match(stops[0].caption, /^It keeps the data in a file\./);
  assert.ok(savingFiles(await mapOf({ "database.py": "import json\nimport os\n\ndef save():\n    pass\n" })).has("database.py"));
  // This one sends it somewhere else, so we can't tell. And with a real database, that's the answer.
  assert.equal(savingFiles(await mapOf({ "database.py": "import json\nimport requests\n\ndef save():\n    pass\n" })).size, 0);
  assert.equal(savingFiles(await mapOf({ ...inFile, ...shop })).get("server/db.js")?.does, "It works with the database.");
});

test("in an app for Android or Flutter, the class called database opens it", async () => {
  const saving = savingFiles(await mapOf({
    "app/src/main/java/com/notes/data/AppDatabase.kt": "package com.notes.data\n\nimport androidx.room.Database\nimport androidx.room.RoomDatabase\n\n@Database(entities = [Note::class], version = 1)\nabstract class AppDatabase : RoomDatabase() {\n  abstract fun noteDao(): NoteDao\n}\n",
    "app/src/main/java/com/notes/data/Note.kt": "package com.notes.data\n\nimport androidx.room.Entity\n\n@Entity\ndata class Note(val id: Int)\n",
  }));
  assert.deepEqual([...saving.values()].map((s) => s.does), ["It connects the code to the database.", "It describes what the data looks like."]);
});

test("settings on a phone aren't a database, and come after the real one", async () => {
  const file = (name: string, tool: string, does: string) => `import 'package:${tool}/${tool}.dart';\n\nclass ${name} {\n  void ${does}() {}\n}\n`;
  const settings = { "lib/excel_report.dart": file("ExcelReport", "shared_preferences", "saveDataReport"), "lib/language_data.dart": file("LanguageData", "shared_preferences", "saveLanguage"), "lib/theme_data.dart": file("ThemeDataSaver", "get_storage", "saveTheme") };
  const sqlite = Object.fromEntries(["order", "person", "price", "stock", "visit", "wish"].map((name) => [`lib/data/sqlite_${name}_repository.dart`, file(`Sqlite${name}Repository`, "sqflite_sqlcipher", "save")]));
  assert.deepEqual(await names({ ...settings, ...sqlite }), Object.keys(sqlite).map((path) => path.split("/").pop()));
  // In a small app it can be all there is.
  const { stops } = await answer(settings);
  assert.equal(stops.length, 3);
  for (const { caption } of stops) assert.match(caption, /^It works with what's kept on the device itself\. /);
  // The same in a browser, and in React Native.
  const js = (tool: string) => `import storage from "${tool}";\nexport const saveData = () => storage;\n`;
  const saving = savingFiles(await mapOf({ "src/a.ts": js("localforage"), "src/b.ts": js("@react-native-async-storage/async-storage"), "src/c.ts": js("better-sqlite3"), "src/d.ts": js("localforage") + 'import sql from "better-sqlite3";\nexport const both = sql;\n' }));
  assert.deepEqual([...saving].map(([path, { does }]) => [path, /device/.test(does)]), [["src/a.ts", true], ["src/b.ts", true], ["src/c.ts", false], ["src/d.ts", false]]);
});

test("a repository counts when it uses the database through another file", async () => {
  const app = {
    "lib/core/database.dart": "import 'package:drift/drift.dart';\n\nclass AppDatabase {\n  void open() {}\n}\n",
    "lib/notes/note_local_datasource.dart": "import '../core/database.dart';\n\nclass NoteLocalDatasource {\n  void saveNote() {}\n}\n",
    "lib/notes/note_repository_impl.dart": "import 'note_local_datasource.dart';\n\nclass NoteRepositoryImpl {\n  void saveNote() {}\n}\n",
    // This one asks a server, and this one only passes the others on.
    "lib/news/news_repository.dart": "import 'package:http/http.dart';\n\nclass NewsRepository {\n  void getNews() {}\n}\n",
    "lib/notes/repository.dart": "export '../core/database.dart';\nexport 'note_repository_impl.dart';\n",
  };
  const saving = savingFiles(await mapOf(app));
  assert.deepEqual([...saving].map(([path, { does }]) => `${path.split("/").pop()}: ${does}`).sort(), ["database.dart: It connects the code to the database.", "note_local_datasource.dart: It reads and writes the data.", "note_repository_impl.dart: It reads and writes the data."]);
});

test("what prepares tests, and a script in Dart, comes after the rest", async () => {
  const js = 'import storage from "better-sqlite3";\nexport const saveData = () => storage;\n', dart = "import 'package:cloud_firestore/cloud_firestore.dart';\n\nvoid saveData() {}\n";
  const saving = savingFiles(await mapOf({ "src/orders.ts": js, "jest.setup.ts": js, "lib/orders.dart": dart, "scripts/add_test_user.dart": dart }));
  const tells = (path: string) => saving.get(path)?.tells ?? 0;
  assert.ok(tells("src/orders.ts") > tells("jest.setup.ts") && tells("lib/orders.dart") > tells("scripts/add_test_user.dart"));
});

test("finding what saves data stays quick with strange names", async () => {
  const map = await mapOf(shop);
  const file = map.files.find((f) => f.path.endsWith("db.js"))!;
  const strange = ["connect db ".repeat(9_000), "_populate".repeat(11_000), "Repository".repeat(10_000), "db_".repeat(33_000), "A".repeat(100_000), "data_source_impl_".repeat(6_000), "jest-".repeat(20_000)];
  const files = ["js", "java", "cs", "py", "dart"].flatMap((ending) => strange.map((name) => ({ ...file, path: `${name}.${ending}`, external: [name, `mongoose/${name}`] })));
  assert.ok(quickest(600, () => () => savingFiles({ ...map, files })) < 600);
});
