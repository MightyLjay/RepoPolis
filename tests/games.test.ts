import assert from "node:assert/strict";
import { test } from "node:test";
import { besideTheCode } from "../lib/files.ts";
import { Games } from "../lib/games.ts";
import { highlightsTour } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest, roadsFrom } from "./helpers.ts";

const door = async (project: Record<string, string>) => {
  const stop = highlightsTour(await mapOf(project)).stops.find((s) => s.title === "The front door");
  return stop && `${stop.path}: ${stop.caption}`;
};
const godot = (scene: string, more = "") => `config_version=5\n\n[application]\n\nrun/main_scene="res://${scene}"\nconfig/icon="res://icon.png"\n${more}`;

test("in a game made with Godot, a scene leads to its scripts, its pictures and other scenes", async () => {
  const game = {
    "project.godot": godot("World.tscn"),
    "World.tscn": '[gd_scene load_steps=3 format=2]\n\n[ext_resource path="res://player/Player.tscn" type="PackedScene" id=1]\n[ext_resource path="res://icon.png" type="Texture" id=2]\n[ext_resource path="res://gone.png" type="Texture" id=3]\n',
    "player/Player.tscn": '[gd_scene format=3 uid="uid://abc123"]\n\n[ext_resource type="Script" uid="uid://def456" path="res://player/Player.gd" id="1"]\n[ext_resource type="Shape" path="res://shapes.tres::4" id="2"]\n',
    "player/Player.gd": 'extends "res://player/Actor.gd"\n# preload("res://World.tscn")\nconst Bullet = preload("Bullet.tscn")\nconst Menu = preload(\'../ui/Menu.gd\')\nconst Hero = preload("uid://abc123")\n',
    "player/Actor.gd": "extends Node\n", "player/Bullet.tscn": "[gd_scene]\n", "ui/Menu.gd": 'extends Node\nfunc back():\n\tget_tree().change_scene("res://World.tscn")\n', "shapes.tres": "[gd_resource]\n", "icon.png": "",
  };
  assert.deepEqual(await roadsFrom("project.godot", game), ["World.tscn", "icon.png"]);
  assert.deepEqual(await roadsFrom("World.tscn", game), ["icon.png", "player/Player.tscn"]);
  assert.deepEqual(await roadsFrom("player/Player.tscn", game), ["player/Player.gd", "shapes.tres"]);
  assert.deepEqual(await roadsFrom("player/Player.gd", game), ["player/Actor.gd", "player/Bullet.tscn", "player/Player.tscn", "ui/Menu.gd"]);
  assert.deepEqual(await roadsFrom("ui/Menu.gd", game), ["World.tscn"]);
  // A game in C# names its scenes the same way.
  assert.deepEqual(await roadsFrom("Main.cs", { ...game, "Main.cs": 'class Main { void Go() { GD.Load<PackedScene>("res://World.tscn"); } }' }), ["World.tscn"]);
});

test("a script leads to the classes and helpers that it uses by their name", async () => {
  const game = {
    "project.godot": godot("Main.tscn", '\n[autoload]\n\nAudio="*res://audio.gd"\nglobal="*res://global.gd"\n\n[display]\nwindow="res://Main.tscn"\n'),
    "Main.tscn": "[gd_scene]\n", "audio.gd": "extends Node\n", "global.gd": "extends Node\n",
    "enemy.gd": "class_name Enemy extends Node\n",
    "boss.gd": "extends Enemy\nfunc die():\n\tAudio.play()\n\tglobal.score += 1\n",
    "coin.gd": 'extends Node\nvar global = "Enemy"\n# Audio.play()\nfunc take():\n\tself.Enemy = global\n',
  };
  assert.deepEqual(await roadsFrom("boss.gd", game), ["~audio.gd", "~enemy.gd", "~global.gd"]);
  assert.deepEqual(await roadsFrom("coin.gd", game), []);
  // Two games in one project, each with its own "Enemy".
  const two = Object.fromEntries(["a", "b"].flatMap((folder) => Object.entries(game).map(([path, code]) => [`${folder}/${path}`, code])));
  assert.deepEqual(await roadsFrom("b/boss.gd", two), ["~b/audio.gd", "~b/enemy.gd", "~b/global.gd"]);
  // A plugin has no game around it.
  assert.deepEqual(await roadsFrom("addons/chat/window.gd", { "addons/chat/window.gd": 'const Bubble = preload("res://addons/chat/bubble.gd")\n', "addons/chat/bubble.gd": "" }), ["addons/chat/bubble.gd"]);
});

test("the first tour of a game starts at its first scene", async () => {
  const scripts = { "Assets/Scripts/Food.cs": "public class Food : MonoBehaviour { Snake snake; }", "Assets/Scripts/Snake.cs": "public class Snake : MonoBehaviour { }" };
  const settings = (...scenes: [number, string][]) => ({ "ProjectSettings/EditorBuildSettings.asset": `EditorBuildSettings:\n  m_Scenes:${scenes.map(([on, path]) => `\n  - enabled: ${on}\n    path: ${path}\n    guid: 2cda990e2423bbf4892e6590ba056729`).join("") || " []"}\n` });
  const scenes = { "Assets/Scenes/Main Menu.unity": "%YAML 1.1\n", "Assets/Scenes/Level 1.unity": "%YAML 1.1\n" };
  const unity = { ...scripts, ...scenes, ...settings([0, "Assets/Scenes/Level 1.unity"], [1, "Assets/Scenes/Main Menu.unity"], [1, "Assets/Scenes/Level 1.unity"]) };
  assert.equal(await door(unity), "Assets/Scenes/Main Menu.unity: The game starts in this scene, as its settings say.");
  assert.equal(purposesOf(await mapOf(unity)).get("Assets/Scenes/Main Menu.unity")!.text, "A scene of the game, such as a level or a menu: main menu. The game starts here.");
  assert.equal(await door({ ...scripts, "Assets/Main.unity": "%YAML 1.1\n", ...settings() }), "Assets/Main.unity: It's the only scene of the game, so the game starts here.");
  assert.match((await door({ ...scripts, ...scenes, ...settings() }))!, /^Assets\/Scripts\/Food\.cs: No file has a name/);

  const game = { "project.godot": godot("ui/Title.tscn"), "ui/Title.tscn": '[ext_resource path="res://ui/Title.gd" type="Script" id=1]\n', "ui/Title.gd": "extends Node\n" };
  assert.equal(await door(game), "ui/Title.tscn: The game starts in this scene, as its settings say. It leads to 1 other place.");
  assert.match((await door({ ...game, "project.godot": 'run/main_scene="uid://abc123"\n', "ui/Title.tscn": '[gd_scene format=3 uid="uid://abc123"]\n' }))!, /^ui\/Title\.tscn: The game starts/);
  const two = Object.fromEntries(["a", "b"].flatMap((folder) => Object.entries(game).map(([path, code]) => [`${folder}/${path}`, code])));
  assert.match((await door(two))!, /^a\/ui\/Title\.tscn: The project holds 2 separate games\. This is the first scene of one of them\./);
  // A small game that only comes with something else.
  const engine = Object.fromEntries(["main", "draw", "sound", "input", "world", "file", "text"].map((name) => [`src/${name}.py`, "import draw\n"]));
  assert.match((await door({ ...engine, "try/project.godot": godot("Title.tscn"), "try/Title.tscn": "" }))!, /^src\/main\.py/);
});

test("plugins by other people aren't what a game is about", async () => {
  const chat = { "addons/chat/chat.gd": "extends Node\n", "addons/chat/bubble.gd": "extends Node\n" };
  const beside = async (project: Record<string, string>, name: string) => {
    const map = await mapOf(project);
    return besideTheCode({ ...map, repo: { ...map.repo, name } })("addons/chat/chat.gd");
  };
  const game = { ...chat, "project.godot": godot("Main.tscn"), "Main.tscn": "", "main.gd": "" };
  assert.equal(await beside(game, "space-war"), true);
  assert.equal(await beside(game, "godot-chat"), false); // here the plugin is the project, and the game is there to try it out
  assert.equal(await beside(chat, "space-war"), false);
  assert.equal(await beside({ ...chat, "project.godot": godot("addons/chat/Try.tscn"), "addons/chat/Try.tscn": "" }, "bubbles"), false);
});

test("finding the roads of a game stays fast, whatever its files hold", () => {
  const pieces = ['"', '"\\"', "'\\'", '"""', "#", '"res://', 'uid="uid://a" path="', 'load("', "load( ", "class_name ", "a.", "Aa ", "[autoload]\n", 'A="*res://', "\n", "- enabled: 1\n", "- enabled: 1 path: "];
  for (const piece of pieces) {
    const content = piece.repeat(300_000 / piece.length);
    const files = ["project.godot", "a.gd", "a.tscn", "ProjectSettings/EditorBuildSettings.asset"].map((path) => ({ path, content, bytes: content.length }));
    const spent = quickest(500, () => () => {
      const games = new Games(files);
      return files.map((file) => [games.usedBy(file), games.firstScene(file)]);
    });
    assert.ok(spent < 500, `${JSON.stringify(piece)} took ${Math.round(spent)} ms`);
  }
});
