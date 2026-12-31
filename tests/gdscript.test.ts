import assert from "node:assert/strict";
import { test } from "node:test";
import { districtSigns } from "../lib/city/signs.ts";
import { planCity } from "../lib/city/layout.ts";
import { languageName } from "../lib/city/colors.ts";
import { readGodotScript } from "../lib/gdscript.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest } from "./helpers.ts";

const PLAYER = `extends CharacterBody2D

## Walks, jumps and takes damage. Holds the [member health] of the [Player].

# How fast it walks
@export var speed := 400.0

enum State {
	WALKING,
	JUMPING,
}

func _ready() -> void:
	$Button.pressed.connect(
		func _on_pressed():
			jump()
	)

func jump(height := 10,
	message = """
func fake():
no indent at all
"""
) -> void:
	# func commented_out():
	velocity.y = -height

	print("func also_fake(): {")
# This comment stands at the start of the line, but the function goes on.
	move()

static func add(a, b): return a + b
@rpc("any_peer") func take_damage(amount):
	health -= amount

class Bullet extends Node2D:
	var power = 1
	func fly():
		pass


	func land():
		pass

func last():
	pass
`;

test("the functions in a Godot script are its floors", () => {
  const floors = readGodotScript(PLAYER).map((s) => `${s.line}+${s.lines} ${s.kind} ${s.in ? `${s.in}.` : ""}${s.name}`);
  assert.deepEqual(floors, [
    "8+4 type State", "13+5 function _ready", "19+12 function jump", "32+1 function add", "33+2 function take_damage",
    "36+8 class Bullet", "38+2 method Bullet.fly", "42+2 method Bullet.land", "45+2 function last",
  ]);
  // A bracket or a text that never closes doesn't take the rest of the file with it.
  assert.deepEqual(readGodotScript('func a():\n\tb((\nfunc c():\n\tpass\nvar d = "x\nfunc e():\n\tpass').map((s) => s.name), ["a", "c", "e"]);
  assert.deepEqual(readGodotScript("func a():\r\n\tpass\r\n\r\nfunc b():\r\n\tpass\r\n").map((s) => `${s.name} ${s.line}+${s.lines}`), ["a 1+2", "b 4+2"]);
  assert.deepEqual(readGodotScript(""), []);
});

const GAME = {
  "project.godot": 'config_version=5\nrun/main_scene="res://main.tscn"\n',
  "main.tscn": '[gd_scene format=3]\n[ext_resource path="res://scripts/player.gd"]\n[ext_resource path="res://models/player.tres"]\n',
  "scripts/player.gd": PLAYER,
  "scripts/coin.gd": "extends Area2D\n\n# How much it's worth\nvar worth = 1\n\n# Called when the node enters the scene tree for the first time.\nfunc _ready():\n\tpass\n\nfunc collect():\n\tqueue_free()\n\nfunc spin_around():\n\tpass\n",
  "scripts/menu.gd": "class_name Menu extends Control\nfunc open_settings():\n\tpass\nfunc start_game():\n\tpass\n",
  "scripts/bat.gd": 'extends "res://scripts/coin.gd"\nenum CELL_TYPES { WALL }\nfunc _process(delta):\n\tpass\n',
  "scripts/save_file.gd": "class_name SaveFile\nextends Resource\nfunc _init():\n\tpass\nfunc write_score():\n\tpass\n",
  "scripts/index.gd": "@tool\nextends EditorPlugin\nconst Menu = preload(\"res://scripts/menu.gd\")\n",
  "models/player.tres": "[gd_resource]\n",
};

test("a script of a Godot game says what it does, and a question finds its functions", async () => {
  const map = await mapOf(GAME);
  const says = (path: string) => purposesOf(map).get(path)!.text;
  assert.equal(says("scripts/player.gd"), "Walks, jumps and takes damage.");
  assert.equal(map.files.find((f) => f.path === "scripts/player.gd")!.about, "Walks, jumps and takes damage.");
  // What stands above a line is about that line, and Godot's own first comment isn't the author's.
  assert.equal(says("scripts/coin.gd"), "Controls a part of the game: coin. It can collect and spin around.");
  assert.equal(says("scripts/menu.gd"), "Draws a part of the screen: menu. It can open settings and start game.");
  assert.equal(says("scripts/bat.gd"), "Controls a part of the game: bat.");
  assert.equal(says("scripts/save_file.gd"), "Code of the game, in Godot's own language: save file. It can write score.");
  assert.equal(says("scripts/index.gd"), "Code of the game, in Godot's own language: scripts.");

  // Godot calls "_ready" itself, so a stop names what the script adds.
  const [coin] = answerBySearch(map, "How do you collect a coin?").stops;
  assert.match(coin.caption, /It holds collect and spin_around\. 1 other file uses it/);

  const answer = answerBySearch(map, "How does the player jump?");
  assert.equal(answer.stops[0].path, "scripts/player.gd");
  assert.match(answer.stops[0].caption, /jump on line 19/);
  assert.equal(languageName(map.files.find((f) => f.path === "scripts/player.gd")!.language), "GDScript (Godot)");
  assert.equal(map.stats.estimatedFiles, 0);
  const signs = districtSigns(planCity(map), {}).map((s) => s.text);
  assert.ok(signs.includes("Game code") && signs.includes("3D models"), signs.join(", "));
});

test("the tour of a Godot game doesn't stop at the tests of a plugin", async () => {
  const tests = { "addons/talk/test/test_talk.gd": "extends Node\nfunc test_talk():\n\tpass\n", "addons/talk/talk.gd": "extends Node\n" };
  assert.ok(!highlightsTour(await mapOf({ ...GAME, ...tests })).stops.some((s) => s.path.startsWith("addons/")));
  assert.ok(highlightsTour(await mapOf({ ...GAME, "test/test_player.gd": "extends Node\nfunc test_jump():\n\tpass\n" })).stops.some((s) => s.path === "test/test_player.gd"));
});

test("a .gd file of GAP, a language for maths, isn't called a game", async () => {
  const map = await mapOf({ "lib/group.gd": '#############\n##\nDeclareOperation( "Order", [ IsGroup ] );\n', "lib/group.gi": "InstallMethod( Order );\n" });
  assert.equal(map.files.find((f) => f.path === "lib/group.gd")!.language, "other");
  assert.doesNotMatch(purposesOf(map).get("lib/group.gd")!.text, /game|Godot/);
});

test("reading a Godot script stays fast, whatever is in it", () => {
  for (const part of ['"', "'", '"""', "#", "(", ")", "func a", "func a():\n", "\tfunc a():\n", "@a ", "@a(", "class ", "enum A {", "[member ", "\\", " ", "\t", "static ", "extends "]) {
    const content = part.repeat(Math.ceil(200_000 / part.length));
    const ms = quickest(400, () => () => readGodotScript(content));
    assert.ok(ms < 400, `${JSON.stringify(part)} took ${Math.round(ms)} ms`);
  }
});
