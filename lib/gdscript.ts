// Finds the functions and classes in a script of Godot, a program for making games. Its language is called GDScript, and
// there are no rules for it that tree-sitter can use here. So it's read line by line: as in Python, everything that
// belongs to a function stands further to the right than its first line.
import { arrangeSymbols, type FoundSymbol } from "./symbols.ts";
import type { CodeSymbol } from "./types.ts";

/** Both can hold words that look like code, and brackets. Every ending is optional, so a missing one can't make this slow. */
const TEXT_OR_COMMENT = /"""[^]*?(?:"""|$)|'''[^]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|#.*/g;
/** "func jump():", "static func add(a, b):", "@rpc("any_peer") func shoot():", "class Bullet extends Node2D:" and "enum State {" */
const NAMED = /^(?:@\w{1,40}(?:\([^()\n]{0,200}\))?[ \t]{1,9}){0,5}(?:(?:static|remote|master|puppet|remotesync|mastersync|puppetsync|sync|slave)[ \t]{1,9})?(func|class|enum)[ \t]{1,9}(\w{1,200})/;
const KINDS: Record<string, FoundSymbol["kind"]> = { func: "function", class: "class", enum: "type" };

export function readGodotScript(content: string): CodeSymbol[] {
  // A text of several lines becomes a pair of brackets, because the lines in it don't end a function either.
  const code = content.replace(TEXT_OR_COMMENT, (found) => (found.startsWith("#") ? "" : found.includes("\n") ? `(${found.replace(/[^\n]/g, "")})` : '""'));
  const found: FoundSymbol[] = [];
  /** What this line can still belong to, the outermost first. */
  let around: { symbol: FoundSymbol; indent: number }[] = [];
  let brackets = 0;
  for (const [row, line] of code.split("\n").entries()) {
    const text = line.trim();
    if (!text) continue;
    const indent = line.search(/\S/), [, word, name] = NAMED.exec(text) ?? [];
    // A bracket that never closes mustn't swallow the rest of the file.
    if (word && !indent) brackets = 0;
    if (!brackets) {
      around = around.filter((one) => one.indent < indent);
      if (word) {
        const symbol = { kind: KINDS[word], name, start: row, end: row };
        found.push(symbol);
        around.push({ symbol, indent });
      }
    }
    for (const { symbol } of around) symbol.end = row;
    for (const c of text) {
      if (c === "(" || c === "[" || c === "{") brackets++;
      else if ((c === ")" || c === "]" || c === "}") && brackets) brackets--;
    }
  }
  return arrangeSymbols(found);
}
