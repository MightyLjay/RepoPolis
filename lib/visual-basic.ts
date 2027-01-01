// Visual Basic (.NET), a language that many first programs with windows are written in. There are no rules for it that
// tree-sitter can use here, so it's read line by line: whatever starts with "Sub" ends with "End Sub". Its files don't
// import each other either. Any file can say "FrmBooks.Show()", and use what a "Module" shares, so they're found by name.
import type { Led } from "./pages-by-name.ts";
import { closest, dirOf } from "./paths.ts";
import { kindOfClass } from "./screens.ts";
import { arrangeSymbols, type FoundSymbol } from "./symbols.ts";
import type { CodeSymbol, RepoFile, SourceFile } from "./types.ts";

/** Texts and comments can hold words that look like code. Every ending is optional, so a missing one can't make this slow. */
const TEXT_OR_COMMENT = /"(?:[^"\n]|"")*"?|'.*|\bREM\b(?![ \t]*[=.(]).*/gi;
const codeIn = (content: string) => content.replace(/\r/g, "").replace(TEXT_OR_COMMENT, (found) => (found.startsWith('"') ? '""' : ""));

const BEFORE_A_NAME = String.raw`(?:<[^<>\n]{0,300}>[ \t]{0,9})?(?:(?:Public|Private|Protected|Friend|Shared|Partial|MustInherit|NotInheritable|Overrides|Overridable|NotOverridable|MustOverride|Overloads|Shadows|Async|Iterator|Static)[ \t]{1,9}){0,6}`;
/** "Public Class FrmBooks", "Module Database", "Private Sub Save_Click(…) Handles Save.Click" and "Async Function Load() As Task". */
const NAMED = new RegExp(`^${BEFORE_A_NAME}(Class|Module|Structure|Interface|Enum|Sub|Function)[ \\t]{1,9}\\[?(\\w{1,200})`, "i");
const ENDS = /^End[ \t]{1,9}(Class|Module|Structure|Interface|Enum|Sub|Function)\b/i;
/** A function without a name, of several lines, ends with "End Sub" too: "AddHandler Save.Click, Sub(sender, e)". */
const WITHOUT_A_NAME = /\b(Sub|Function)[ \t]{0,9}\([^()\n]{0,300}\)(?:[ \t]{1,9}As[ \t]{1,9}[\w.]{1,100})?[ \t]*$/i;
const KINDS: Record<string, FoundSymbol["kind"]> = { sub: "function", function: "function", interface: "type", enum: "type" };

/** "Imports System.IO, MySql.Data.MySqlClient" and "Imports Excel = Microsoft.Office.Interop.Excel". */
export const importsInVisualBasic = (content: string): string[] =>
  [...new Set(Array.from(content.matchAll(/^[ \t]*Imports[ \t]{1,9}([^\n']{1,500})/gim), ([, names]) => names.split(",").map((name) => /^(?:\w{1,100}\s{0,9}=\s{0,9})?([A-Za-z_][\w.]{0,200})$/.exec(name.trim())?.[1] ?? "")).flat().filter(Boolean))];

const DEEPEST = 40;

export function readVisualBasic(content: string): CodeSymbol[] {
  const found: FoundSymbol[] = [];
  /** What hasn't ended yet, the outermost first. Nobody puts more than a few inside each other. */
  let open: { word: string; symbol?: FoundSymbol }[] = [];
  const lines = codeIn(content).split("\n");
  for (const [row, line] of lines.entries()) {
    // "Sub New() : End Sub" stands on one line, but "Show(owner:=Me)" is one piece.
    for (const part of line.split(/:(?!=)/)) {
      const text = part.trim(), ends = ENDS.exec(text)?.[1].toLowerCase();
      if (ends) {
        const at = open.map(({ word }) => word).lastIndexOf(ends);
        if (at < 0) continue;
        // What never ended in between has no more than its first line: "MustOverride Sub Draw()".
        const { symbol } = open[at];
        if (symbol) symbol.end = row;
        open = open.slice(0, at);
        continue;
      }
      const [, word, name] = NAMED.exec(text) ?? [];
      if (word) {
        // A function never holds another one with a name, so the one before has ended.
        while (/^(sub|function)$/.test(open.at(-1)?.word ?? "")) open.pop();
        const symbol: FoundSymbol = { kind: KINDS[word.toLowerCase()] ?? "class", name, start: row, end: row };
        found.push(symbol);
        if (open.length < DEEPEST) open.push({ word: word.toLowerCase(), symbol });
      } else if (open.length < DEEPEST) {
        const unnamed = WITHOUT_A_NAME.exec(text)?.[1];
        if (unnamed) open.push({ word: unnamed.toLowerCase() });
      }
    }
  }
  return arrangeSymbols(found);
}

const isCode = (path: string) => /\.vb$/i.test(path);
/** Visual Studio draws a window into a file of its own, which says that it's a window: "FrmBooks.Designer.vb". */
const isDrawn = (path: string) => /\.designer\.vb$/i.test(path);
const INHERITS = /^[ \t]*Inherits[ \t]{1,9}([\w.]{1,200})/im;
/** The window that the program opens first, in "My Project/Application.myapp". */
const FIRST_WINDOW = /<MySubMain>true<\/MySubMain>\s{0,20}<MainForm>(\w{1,200})<\/MainForm>/;
/** "Dim con As", "ByVal book As", "Private Sub save(" and "For Each row In" give something a name in the file itself. */
const OWN_NAME = /\b(\w{1,200})(?:\([^()\n]{0,100}\))?[ \t]{1,9}As\b|\b(?:Dim|Const|Each|For|Using|Catch|Sub|Function|Property)[ \t]{1,9}(\w{1,200})/gi;
/** What a module shares with every other file: "Public con As New SqlConnection(…)", "Public cmd, reader As Object". */
const SHARED = /^[ \t]*(?:Public|Friend|Global)[ \t]{1,9}(?:(?:Const|ReadOnly|WithEvents|Property)[ \t]{1,9}){0,2}(\w{1,100}(?:[ \t]{0,9},[ \t]{0,9}\w{1,100}){0,20})(?:\(\))?(?:[ \t]{1,9}As\b|[ \t]{0,9}=)/gim;
/** A word in the code. What follows a dot belongs to whatever stands before it, except for "My.Forms.FrmBooks". */
const WORD = /(\bMy\.Forms\.|\.[ \t]{0,9}|\b(?:As|New)[ \t]{1,9}(?:New[ \t]{1,9})?)?\b([A-Za-z_]\w{1,199})\b/gi;

/** The files of programs in Visual Basic that use each other. Names mean the same with capitals and without. */
export class VisualBasic {
  private code = new Map<string, string>();
  /** The name of a class, module or window → the files that have it. Programs next to each other can all have a "Form1". */
  private types = new Map<string, string[]>();
  /** The same for what a module shares. */
  private shared = new Map<string, string[]>();
  private content = new Map<string, string>();
  private first = new Set<string>();

  constructor(sources: SourceFile[]) {
    const settings: SourceFile[] = [];
    for (const source of sources) {
      if (/\.myapp$/i.test(source.path)) settings.push(source);
      if (!isCode(source.path)) continue;
      this.content.set(source.path.toLowerCase(), source.content);
      if (isDrawn(source.path)) continue;
      const code = codeIn(source.content);
      this.code.set(source.path, code);
      const modules = new Set(Array.from(code.matchAll(/^[ \t]*(?:(?:Public|Friend)[ \t]{1,9})?Module[ \t]{1,9}(\w{1,200})/gim), ([, name]) => name));
      for (const { name, kind, in: around } of readVisualBasic(source.content)) {
        if (kind === "method" ? modules.has(around!) : !around) add(kind === "method" ? this.shared : this.types, name, source.path);
      }
      if (modules.size) for (const [, names] of code.matchAll(SHARED)) for (const name of names.split(",")) add(this.shared, name.trim(), source.path);
    }
    for (const { path, content } of settings) {
      const name = FIRST_WINDOW.exec(content)?.[1].toLowerCase(), all = this.types.get(name ?? "");
      if (all) this.first.add(closest(all, path));
    }
  }

  /** True for the window that the program opens first. */
  opens = (path: string) => this.first.has(path);

  /** What the class in this file is on the screen, by what its drawing says that it's built on. */
  onScreen(path: string): RepoFile["onScreen"] {
    const parentIn = (name: string) => INHERITS.exec(codeIn(this.content.get(name.toLowerCase()) ?? ""))?.[1];
    if (!this.code.has(path)) return undefined;
    return kindOfClass("c_sharp", parentIn(path) ?? parentIn(drawingOf(path)) ?? "");
  }

  usedBy({ path }: SourceFile): Led[] {
    const code = this.code.get(path);
    if (code === undefined) return [];
    // The buttons and lists of a window have their names in its drawing.
    const own = new Set<string>();
    for (const text of [code, codeIn(this.content.get(drawingOf(path).toLowerCase()) ?? "")]) for (const [, typed, named] of text.matchAll(OWN_NAME)) own.add((typed ?? named).toLowerCase());
    const found = new Set<string>();
    for (const [, before = "", word] of code.replace(/^[ \t]*Imports\b.*$/gim, "").matchAll(WORD)) {
      if (before.startsWith(".")) continue;
      const name = word.toLowerCase();
      const all = before || !own.has(name) ? this.types.get(name) ?? (before ? undefined : this.shared.get(name)) : undefined;
      if (!all || all.includes(path)) continue;
      const to = closest(all, path);
      // Of several programs in one project, none opens the windows of another.
      if (all.length === 1 || dirOf(to) === dirOf(path) || to.split("/")[0] === path.split("/")[0]) found.add(to);
    }
    return [...found].map((to) => ({ to, link: false }));
  }
}

const drawingOf = (path: string) => path.replace(/\.vb$/i, ".Designer.vb");

function add(names: Map<string, string[]>, name: string, path: string) {
  const known = names.get(name.toLowerCase());
  if (!known) names.set(name.toLowerCase(), [path]);
  else if (!known.includes(path)) known.push(path);
}
