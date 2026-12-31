// Roads in a game, and the scene that it starts in. A scene lists the scripts, pictures and other scenes that it uses.
// Godot writes "res://player/Player.gd", and "res://" is the folder with "project.godot" in it. Unity gives every file
// a code of 32 letters and digits, and writes it in a note next to the file: "Player.cs.meta".
import { joinPath } from "./paths.ts";
import type { SourceFile } from "./types.ts";

const IN_GODOT = /\.(gd|tscn|tres|godot|gdshader|cs)$/;
/** A path or a short code in quotes. After "::" comes a piece inside that file. */
const ADDRESS = /["'*](res|uid):\/\/([^"'\n:]{1,300})/g;
/** "uid://dfpisimsgf5ce" and the path that it stands for, next to each other. */
const CODE_AND_PATH = /\buid="uid:\/\/(\w{1,40})" path="res:\/\/([^"\n:]{1,300})"/g;
const OWN_CODE = /^\s{0,9}\[gd_(?:scene|resource)\b[^\]\n]{0,300}\buid="uid:\/\/(\w{1,40})"/;
/** Without "res://" it's a path from the script itself: preload("Bullet.tscn"). */
const FROM_HERE = /(?:\b(?:pre)?load\(\s{0,9}|^extends[ \t]{1,9})["']([^"'\n:]{1,300})["']/gm;
const COMMENT_LINE = /^[ \t]*#.*$/gm;
const TEXT_OR_COMMENT = /"""[^]*?(?:"""|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|#.*/g;

const IN_UNITY = /\.(unity|prefab|asset|mat|\w*controller|anim|asmdef|asmref|playable|mixer|preset|spriteatlas(v2)?|shadergraph|guiskin|terrainlayer)$/i;
const UNITY_CODE = /\bguid:\s?([0-9a-f]{32})\b/gi;
/** "SceneManager.LoadScene("Level 1")" */
const OPENS_A_SCENE = /\bLoadScene(?:Async)?\(\s{0,9}"([^"\n]{1,300})"/g;
const CS_COMMENT_LINE = /^[ \t]*\/\/.*$/gm;
/** What Unity calls the files that it can find by their code. */
export type UnityCodes = Map<string, string>;
/** How much of a note to read. The code stands in the second line. */
export const NOTE_BYTES = 200;
export const isUnityNote = (path: string) => path.endsWith(".meta");
/** Only a game with scenes or objects in it needs the codes. */
export const usesUnityCodes = (files: { path: string }[]) => files.some((f) => /\.(unity|prefab)$/.test(f.path));
/** Remembers which file a note is about, and its code. */
export function readUnityNote(note: string, text: string, codes: UnityCodes): void {
  const code = /^guid:\s?([0-9a-f]{32})\b/im.exec(text)?.[1];
  if (code) codes.set(code.toLowerCase(), note.replace(/\.meta$/, ""));
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

export class Games {
  private paths: Set<string>;
  /** The folders with a game made with Godot, the deepest first. */
  private roots: string[];
  private byCode = new Map<string, string>();
  /** What every script of a game can use by its name: a class with a "class_name", and what the settings call "autoload". */
  private byName = new Map<string, Map<string, string>>();

  private unity: UnityCodes;
  /** The scenes of a game made with Unity, by their name. A name that several have is left out. */
  private scenes = new Map<string, string | null>();

  constructor(sources: SourceFile[], unity: UnityCodes = new Map()) {
    this.unity = unity;
    for (const { path } of sources) {
      const name = /([^/]+)\.unity$/.exec(path)?.[1];
      if (name) this.scenes.set(name, this.scenes.has(name) ? null : path);
    }
    this.paths = new Set(sources.map((s) => s.path));
    this.roots = sources.filter((s) => /(^|\/)project\.godot$/.test(s.path)).map((s) => folderOf(s.path)).sort((a, b) => b.length - a.length);
    // A plugin comes without a game around it. Its paths start at the folder that a game would get.
    if (!this.roots.length && sources.some((s) => s.path.endsWith(".gd"))) this.roots = [""];
    if (!this.roots.length) return;
    for (const { path, content } of sources) {
      const root = IN_GODOT.test(path) ? this.rootOf(path) : undefined;
      if (root === undefined) continue;
      const own = OWN_CODE.exec(content)?.[1];
      if (own) this.byCode.set(own, path);
      if (/\.(tscn|tres)$/.test(path)) for (const [, code, to] of content.matchAll(CODE_AND_PATH)) if (this.paths.has(root + to)) this.byCode.set(code, root + to);
      const names = this.byName.get(root) ?? new Map<string, string>();
      this.byName.set(root, names);
      const name = path.endsWith(".gd") && /^[ \t]*class_name[ \t]+(\w{1,100})/m.exec(content)?.[1];
      if (name) names.set(name, path);
      if (path.endsWith("project.godot"))
        for (const [, called, to] of (content.split(/^\[autoload\]/m)[1] ?? "").split(/^\[/m)[0].matchAll(/^(\w{1,100})="\*?res:\/\/([^"\n:]{1,300})"/gm)) if (this.paths.has(root + to)) names.set(called, root + to);
    }
  }

  private rootOf(path: string): string | undefined {
    return this.roots.find((root) => path.startsWith(root));
  }

  /** The files that a file of a game uses. A name found in the code is an estimate, and a path or a code isn't. */
  usedBy(source: SourceFile): { to: string; estimated: boolean }[] {
    return [...this.inUnity(source), ...this.inGodot(source)];
  }

  private inUnity({ path, content }: SourceFile): { to: string; estimated: boolean }[] {
    const used = new Set<string>();
    if (this.unity.size && IN_UNITY.test(path)) for (const [, code] of content.matchAll(UNITY_CODE)) used.add(this.unity.get(code.toLowerCase()) ?? "");
    if (this.scenes.size && path.endsWith(".cs")) for (const [, name] of content.replace(CS_COMMENT_LINE, "").matchAll(OPENS_A_SCENE)) used.add(this.scenes.get(name.replace(/^.*\//, "").replace(/\.unity$/, "")) ?? "");
    return [...used].filter((to) => this.paths.has(to)).map((to) => ({ to, estimated: false }));
  }

  private inGodot({ path, content }: SourceFile): { to: string; estimated: boolean }[] {
    const root = this.roots.length && IN_GODOT.test(path) ? this.rootOf(path) : undefined;
    if (root === undefined) return [];
    const used = new Map<string, boolean>();
    const add = (to: string | null | undefined, estimated: boolean) => to && this.paths.has(to) && !used.has(to) && used.set(to, estimated);
    const code = path.endsWith(".gd") ? content.replace(COMMENT_LINE, "") : content;
    for (const [, kind, address] of code.matchAll(ADDRESS)) add(kind === "res" ? root + address : this.byCode.get(address), false);
    if (path.endsWith(".gd")) {
      for (const [, to] of code.matchAll(FROM_HERE)) add(joinPath(folderOf(path), to), false);
      const names = this.byName.get(root)!;
      // "global" can be the name of anything, and "global.score" is the part of the game that's called that.
      if (names.size) for (const [, name, dot] of content.replace(TEXT_OR_COMMENT, '""').matchAll(/(?<!\.)\b([A-Za-z_]\w*)(?=(\.?))/g)) if (dot || /^[A-Z]/.test(name)) add(names.get(name), true);
    }
    return [...used].map(([to, estimated]) => ({ to, estimated }));
  }

  /** The scene that a game starts in, when this file has the settings that say so. */
  firstScene({ path, content }: SourceFile): string | undefined {
    if (/(^|\/)project\.godot$/.test(path)) {
      const [, kind, address] = /^run\/main_scene="(res|uid):\/\/([^"\n]{1,300})"/m.exec(content) ?? [];
      return kind === "res" ? folderOf(path) + address : this.byCode.get(address);
    }
    // Unity keeps a list of the scenes that go into the finished game. It opens the first one.
    const root = /^(.*\/)?ProjectSettings\/EditorBuildSettings\.asset$/.exec(path);
    const scene = root && /^[ \t]*- enabled: 1\s{1,20}path: "?([^"\n\r]{1,300})/m.exec(content)?.[1].trim();
    return scene ? (root[1] ?? "") + scene : undefined;
  }
}
