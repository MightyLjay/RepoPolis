// What the author wrote about a file: the first sentence of the comment it opens with, or the title of a document.
// A project can hold any text at all, so it's read line by line, only near the top, and comes out short and plain.
import { isSupporting, pageRole } from "./files.ts";
import { languageOf } from "./languages.ts";
import { hideSecrets, isSecretFile } from "./secrets.ts";
import { clip } from "./tour.ts";
import type { CodeSymbol } from "./types.ts";

/** Longer than this is a story, not a purpose. */
const LONGEST = 160;
const TOP = 8000;
const TOP_OF_A_PAGE = 20_000;

interface Marks {
  /** What a comment line starts with. */
  line?: RegExp;
  /** How comments of several lines start and end. */
  blocks: [start: string, end: string][];
  /** Lines that can come before the comment about the whole file. */
  before?: RegExp;
  /** A comment right above such a line is about that line, also at the top of the file. */
  detail?: RegExp;
}
const SLASHES: Marks = { line: /^\/\/[/!]?/, blocks: [["/*", "*/"]] };
const HASH: Marks = { line: /^#(?!\[)/, blocks: [] };
const MARKS = new Map<string, Marks>([
  ...["javascript", "typescript", "tsx", "go", "java", "kotlin", "scala", "rust", "c", "cpp", "c_sharp", "swift", "dart", "css", "scss", "less"].map((l) => [l, SLASHES] as const),
  ...["ruby", "shell", "yaml", "toml", "docker", "make"].map((l) => [l, HASH] as const),
  ["python", { ...HASH, blocks: [['"""', '"""'], ["'''", "'''"]] }],
  ["gdscript", {
    line: /^#+/, blocks: [['"""', '"""']],
    before: /^(@?tool|@(icon|static_unload)\b.*|(class_name|extends)\b.*)$/,
    detail: /^(@?(export|onready|rpc|warning_ignore)\w*\b|(static\s)?(var|func)\b|(const|signal|enum|class)\b)/,
  }],
  ["php", { line: /^(\/\/|#(?!\[))/, blocks: SLASHES.blocks, detail: /^define\s*\(/i }],
  ["visual_basic", { line: /^'{1,3}/, blocks: [], before: /^(Option|Imports)\b/i }],
  ["sql", { line: /^--/, blocks: SLASHES.blocks }],
  ...["vue", "svelte", "astro", "html"].map((l) => [l, { ...SLASHES, blocks: [...SLASHES.blocks, ["<!--", "-->"]] }] as [string, Marks]),
]);

/** Godot shows a script's comments in its help, with marks like "[member speed]", "[Player]", "[b]" and "[br]". */
const withoutGodotMarks = (content: string) =>
  content.replace(/^[ \t]*#.*$/gm, (line) => line.replace(/\[(?:member|method|signal|constant|enum|param|annotation|theme_item) ([\w.@]{1,100})\]/g, "$1").replace(/\[br\]/g, " ").replace(/\[\/?(?:b|i|u|s|code|codeblocks?|center|kbd|gdscript|csharp|url)(?:=[^\]]{0,200})?\]/g, "").replace(/\[(@?[A-Z]\w{0,100})\]/g, "$1"));

/** Lines that come before the first comment without being code: `"use client"`, "#!/bin/bash", "<?php", "#pragma once". */
const BEFORE = /^(["']use \w+["'];?|#!.*|<\?php|---|<script[^>]*>|declare\(strict_types=1\);|#(ifndef|define|pragma)\b.*)$/;

/** The first real line of many files. A comment right above it is about the whole file. */
const OPENS = /^(import|from|use|using|package|namespace|module|require|require_relative|@?include|#include|name:|["']use )\b/;

const SMALL_PRINT = /copyright|\(c\) *\d{4}|©|licen[sc]ed? |@licen[sc]e|licen[sc]e\)|spdx-|all rights reserved|permission is hereby|created by .+ on /i;
/** Other notes for tools, and to the author. */
const FOR_TOOLS = /^(changes to this file may cause incorrect|this file is(n't| not) used to |(llms?\/)?ai agents?:|(es|js|ts)(lint|hint) [\w@/-]+:|globals? |type:|webpack|<reference|#?(end)?region|(todo|fixme|hack|xxx|note)\b|do(n.t| not) import (anything )?from this (file|module)\b|this (must|has to|needs to|should) (remain|stay|be|come|go) (here|first|last|at the (top|bottom))\b|syntax ?=|yaml-language|source(mapping)?url|flow-typed|warning\b|(this (file|code) (is|was|has been) )?(auto(matically)?[- ]?generated\b|generated (by|from|with|on|using)\b)|(revision id|revises|create date|author|date|version|file(name)?)\s*:)/i;
/** One line that's only for a tool, also right above or below what the author says: "eslint-disable no-console". */
const TOOL_LINE = /^[\s#*]*((es|js|ts|style|swift|ox|markdown|html)(lint|hint)([-: ]+(disable|enable|env|ignore|configure)\b| [\w@/-]+: ?\S)|(prettier|biome|deno|istanbul|c8|v8|swiftformat|shellcheck|phpcs|rubocop|psalm|codespell|cspell|spell-checker)[-: ]+(ignore|disable|enable|words?|source|skip|suppress)\b|clang-format (off|on)\b|(isort|ruff|pyright|pyre|yapf|fmt|flake8|pylint|mypy|noqa|typed|vim?): ?\w|type: ?ignore|go:[a-z]|@?ts-(check|nocheck|ignore|expect-error)\b|@((no)?flow|format|generated|prettier|jest-environment|jsx\w*)\b|-\*-|(file)?(en)?coding ?[:=] ?[\w-]+\W*$|(frozen_string_literal|warn_indent|shareable_constant_value):|(noqa|nosec|nolint|\+build)\b)/i;
const LIST_OF_PARTS = /^(table of )?contents\W*$/i;
/** What GitHub puts in the workflow files it makes for you, and Create React App in "setupTests.js". It's the same in every project. */
const SAME_EVERYWHERE = /^(for most projects, this workflow file will not need|this workflow uses actions that are not certified|jest-dom adds custom jest matchers)/i;
/** What NetBeans, Eclipse, IntelliJ, PyCharm, Spyder and Colab put in every new file. */
const TEMPLATE = /^[\s#*]*(click nbfs:|to change this (license|licence|template)\b|and open the template in the editor|created (by|with|using) (intellij|netbeans|eclipse|android studio|phpstorm|pycharm|webstorm)\b|this is a sample python script|press .{1,30} to (execute it|search everywhere|toggle the breakpoint)|spyder editor\W*$|this is a temporary script file|automatically generated by colab|original file is located at$|https:\/\/colab\.research\.google\.com\/\S*$|a simple \W{0,3}(link )?fragment\W{1,3}subclass|use the \W{0,3}(link )?\w{1,80}#newinstance\b|create an instance of this fragment|the (class|interface|enum) \w{1,80}\.?$|servlet implementation class \w{1,80}\.?$|you can load different configurations depending on your|declare member variables here\b|called when the node enters the scene tree\b|called every frame\. '?_?delta'? is\b)/i;
/** A copy of a database starts with when and how it was made, and not with what's in it. */
const DUMP = /^--[ \t]*(phpmyadmin sql dump|(mysql|mariadb) dump \d|postgresql database dump)/im;
/** "User: ana", right below "Created by IntelliJ IDEA." */
const TEMPLATE_FACT = /^[\s#*]*(user|date|time)\s*:/i;
/** "Complete project details at https://…" says where to read on, and not what the file does. */
const READ_ON = /^(?:(?:read|see|visit|find|check out) )?(?:(?:our|the|for|all) ){0,2}(?:(?:more|complete|full|further) (?:[\w-]+ ){0,3}(?:details|info(?:rmation)?|instructions|guide|tutorials?|documentation|projects?)|resources for this project)\b[^.:]{0,20}(?::?\s*https?:\/\/\S+|:|\bat)$/i;
/** Who made it, and that everyone may use it. The rest of the comment can still be about the file. */
const SIGNED = /^(?:(?:\w+ )?[Aa]uthors?\s*:|(?:[Tt]his )?[Cc]ode (?:is )?(?:adapted|taken|borrowed|copied) from \p{Lu}[\p{L}.'-]*(?:\s\p{Lu}[\p{L}.'-]*){0,4}\W*$|[Cc]reated on\b|(?:(?:[Cc]reated|[Ww]ritten|[Mm]ade|[Dd]eveloped|[Mm]odified) )?[Bb]y \p{Lu}[\p{L}.'-]*(?:[\s,&]+\p{Lu}[\p{L}.'-]*){0,4}(?:\W+\d{4})?$|[Tt]his (?:example|code|sketch|program)(?: code)? is (?:in |released into )?the [Pp]ublic [Dd]omain)/u;
/** "Rui Santos & Sara Santos - Random Nerd Tutorials": only names, no sentence. */
const ONLY_NAMES = /^[^\p{Ll}\s]\S*(?:\s+[^\p{Ll}\s]\S*){0,9}$/u;
/** "Import required libraries", right above the imports. */
const ABOUT_IMPORTS = /^(?:(?:import|include|load|add)(?:ing)? .{0,40}\b(?:library|libraries|modules?|packages?|headers?)|(?:(?:the|required|necessary|needed) )*libraries(?: .{1,40})?)\W*$/i;
/** "The button is connected to GPIO 4", right above the line that says so in code. */
const ABOUT_PINS = /\b(pins?|gpio)\b/i;
const SETS_A_PIN = /^(#define|const|int|byte|uint8_t|static)\b/;
/** What to do before you run an example. */
const TO_DO_FIRST = /^(first,? )?install .{1,60} first\b/i;
/** "Exit when a command fails", right above "set -e", explains that line and not the script. */
const SHELL_SETTING = /^set [-+]/;
/** One number, text or pattern with a name: `const SECONDS = 60;` */
const ONE_VALUE = /^(?:export |public |private |static |final |readonly )*(?:const|let|var|val)\s+(?:\w+ )?(\w+)(?:\s*:\s*\w+)?\s*=\s*(?:[-+]?\d|["'`/])/;
const ABOUT_SETTING = /\b(exit|stop|fail|abort|error|undefined|unset|echo|trace|debug)/i;

/** The first sentence about this file, or undefined when its author didn't write one. */
export function openingWords(path: string, content: string, symbols: CodeSymbol[] = []): string | undefined {
  if (isSecretFile(path)) return undefined;
  const language = languageOf(path);
  if (language === "markdown") return titleOfDocument(content.slice(0, TOP_OF_A_PAGE));
  if (language === "notebook") return titleOfNotebook(content);
  if (language === "sql" && DUMP.test(content.slice(0, 500))) return undefined;
  const title = language === "html" && pageRole(path) !== "part" ? titleOfPage(content.slice(0, TOP_OF_A_PAGE)) : undefined;
  const marks = MARKS.get(language);
  if (title || !marks) return title;
  if (language === "gdscript") content = withoutGodotMarks(content);
  const name = path.slice(path.lastIndexOf("/") + 1);
  const main = mainSymbol(name, symbols);
  const top = fromTheTop(content.slice(0, TOP), marks, name, main, symbols);
  // A test's only function says what that one test does, in words that mean little without it.
  const sameName = !!main && bare(main.name) === bareBase(name);
  if (top || !main || (isSupporting(path) && !sameName)) return top;
  return aboveSymbol(content.split("\n"), main, language, marks, name, sameName);
}

/**
 * The class or function a file is about: the one it's named after, the only one, or the only class, when it's twice as
 * long as all the rest together. That's how Flask stands in "app.py", between a few small helpers.
 */
export function mainSymbol(fileName: string, symbols: CodeSymbol[]): CodeSymbol | undefined {
  const outer = outerSymbols(fileName, symbols);
  const named = outer.find((s) => bare(s.name) === bareBase(fileName));
  if (named || outer.length === 1) return named ?? outer[0];
  const [only, second] = outer.filter((s) => s.kind === "class");
  const total = outer.reduce((sum, s) => sum + s.lines, 0);
  return only && !second && only.lines * 3 > total * 2 ? only : undefined;
}

/** Never a real name. In code it can't read well, the parser sometimes takes one for a function. */
const KEYWORD = /^(if|else|for|while|switch|case|catch|return|function|class|do|try|new|in|of)$/;

const bare = (name: string) => name.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const bareBase = (fileName: string) => bare(fileName.replace(/(?<=.)\.[^]*$/, ""));

/**
 * C++ writes what a class can do outside of it, mostly in another file: "void Shop::open() { … }". Here that stands in the class again,
 * also when the class itself isn't in this file. In Swift and Rust a whole file can add to a type from another file, with
 * "extension Shop" and "impl Shop". What it adds is what that file is about.
 */
export function withOwners(symbols: CodeSymbol[]): CodeSymbol[] {
  if (symbols.every((s) => s.in)) {
    const here = new Set(symbols.map((s) => s.name));
    return symbols.map((s) => (s.kind === "method" && !here.has(s.in!) ? { ...s, in: undefined, kind: "function" } : s));
  }
  const ownerOf = (s: CodeSymbol) => (s.kind === "function" ? s.name.slice(0, Math.max(s.name.lastIndexOf("::"), 0)).replace(/<.*/, "").split("::").at(-1)! : "");
  /** How many lines of each class stand outside of it. */
  const outside = new Map<string, number>();
  for (const s of symbols) if (ownerOf(s)) outside.set(ownerOf(s), (outside.get(ownerOf(s)) ?? 0) + s.lines);
  if (!outside.size) return symbols;
  const known = new Set(symbols.filter((s) => s.kind === "class").map((s) => s.name));
  return symbols.flatMap((s): CodeSymbol[] => {
    if (s.kind === "class") return [{ ...s, lines: s.lines + (outside.get(s.name) ?? 0) }];
    const owner = ownerOf(s);
    if (!owner) return [s];
    const method: CodeSymbol = { ...s, name: s.name.slice(s.name.lastIndexOf("::") + 2), kind: "method", in: owner };
    if (known.has(owner)) return [method];
    known.add(owner);
    return [{ name: owner, kind: "class", line: s.line, lines: outside.get(owner)! }, method];
  });
}

/** What a file holds at the top level. Ruby and C# wrap it in a module named after the project, so that one is opened. In Python a class in a class is a detail: "Meta". */
export function outerSymbols(fileName: string, symbols: CodeSymbol[]): CodeSymbol[] {
  let outer = symbols.filter((s) => !s.in && !KEYWORD.test(s.name));
  if (/\.py$/.test(fileName)) return outer;
  for (let deep = 0; deep < 5 && outer.length === 1 && bare(outer[0].name) !== bareBase(fileName); deep++) {
    const inner = symbols.filter((s) => s.in === outer[0].name && s !== outer[0] && s.kind !== "method" && s.kind !== "function");
    if (!inner.length) break;
    outer = inner;
  }
  return outer;
}

function fromTheTop(top: string, marks: Marks, name: string, main: CodeSymbol | undefined, symbols: CodeSymbol[]): string | undefined {
  const lines = top.replace(/^\uFEFF/, "").split("\n");
  let seen = false;
  for (let i = 0; i < lines.length; ) {
    const line = lines[i].trim();
    if (!line || BEFORE.test(line.slice(0, 200)) || marks.before?.test(line.slice(0, 200))) {
      i++;
      continue;
    }
    const comment = commentAt(lines, i, marks);
    if (!comment) return belowImports(lines, i, marks, name); // here the code starts
    i = comment.next;
    if (comment.text.every((l) => !l.trim() || TOOL_LINE.test(l.trim()) || TEMPLATE.test(l.slice(0, 200)))) continue; // as if it weren't there
    const isFirst = !seen;
    seen = true;
    // Right above one of several functions, it's about that function only.
    const below = symbols.find((s) => s.line >= i + 1 && s.line <= i + 3 && lines.slice(i, s.line - 1).every(isDecoration));
    // And further down, a comment that touches a line of code is about that line.
    // At the very top it can still be about the file, unless it names the value that the line sets.
    const next = lines[i]?.trim().slice(0, 200) ?? "";
    const note = comment.text.join(" ").trim().slice(0, 200);
    if ((OPENS.test(next) && ABOUT_IMPORTS.test(note)) || (SETS_A_PIN.test(next) && ABOUT_PINS.test(note) && comment.text.length === 1)) continue;
    const aboutALine = below ? below !== main : marks.detail?.test(next) || (!isFirst || (SHELL_SETTING.test(next) && ABOUT_SETTING.test(comment.text[0]))) && !!next && !OPENS.test(next);
    const about = aboutALine ? undefined : firstSentence(comment.text, name);
    if (about && !namesTheValue(about, next, name)) return about;
  }
  return undefined;
}

/** "Only read as an epoch from this second onwards", above `const thresholdSeconds = 1_000_000_000`. Words from the file's own name don't count. */
function namesTheValue(about: string, line: string, fileName: string): boolean {
  const value = ONE_VALUE.exec(line)?.[1] ?? "";
  const words = value.replace(/(?<=[a-z\d])(?=[A-Z])/g, "_").toLowerCase().split("_").map((w) => w.replace(/s$/, ""));
  return words.some((w) => w.length >= 5 && about.toLowerCase().includes(w) && !fileName.toLowerCase().includes(w));
}

/** Some authors describe the file below its imports, in a comment that stands on its own or above the first test. */
function belowImports(lines: string[], at: number, marks: Marks, name: string): string | undefined {
  let i = at;
  while (i < lines.length) {
    const line = lines[i].trim().slice(0, 200);
    if (!line) i++;
    else if (/^(import|from|use|using|#include)\b/.test(line)) {
      // import {
      //   one, two,
      // } from "x";
      if (/[{(]/.test(line) && !/[})]/.test(line)) while (i < lines.length - 1 && !/[})]/.test(lines[i])) i++;
      i++;
    } else break;
  }
  if (i === at || !lines[i]?.trim().startsWith("/**")) return undefined;
  const comment = commentAt(lines, i, marks);
  const next = comment && (lines[comment.next] ?? "").trim();
  return comment && comment.next < lines.length && (!next || /^(test|it|describe)(\.\w+)?\(/.test(next)) ? firstSentence(comment.text, name) : undefined;
}

/** The comment that starts on this line, without its marks, and the line after it. */
function commentAt(lines: string[], at: number, marks: Marks): { text: string[]; next: number } | null {
  const first = lines[at].trim();
  if (marks.line?.test(first)) {
    const text: string[] = [];
    let i = at;
    for (; i < lines.length && marks.line.test(lines[i].trim()); i++) text.push(lines[i].trim().replace(marks.line, ""));
    return { text, next: i };
  }
  const block = marks.blocks.find(([start]) => first.startsWith(start));
  if (!block) return null;
  const [start, end] = block;
  const text: string[] = [];
  for (let i = at; i < lines.length; i++) {
    const line = i === at ? first.slice(start.length) : lines[i];
    const stop = line.indexOf(end);
    text.push(stop < 0 ? line : line.slice(0, stop));
    if (stop >= 0) return { text, next: i + 1 };
  }
  return { text, next: lines.length };
}

const isDecoration = (line: string) => /^\s*(@|\[|#\[)/.test(line);
/** How much of a comment is read, and how far up its first line can be. */
const MOST_LINES = 80;
const FURTHEST = 500;

/** The comment right above the main class or function. In Python it's the text right under it. */
function aboveSymbol(lines: string[], { line }: CodeSymbol, language: string, marks: Marks, name: string, sameName: boolean): string | undefined {
  if (language === "python") {
    let i = line - 1;
    while (i < Math.min(lines.length, line + 10) && !/:\s*(#.*)?$/.test(lines[i].slice(-200))) i++;
    const under = lines[i + 1]?.trim() ?? "";
    const comment = /^("""|''')/.test(under) ? commentAt(lines.slice(i + 1, i + MOST_LINES), 0, marks) : null;
    return comment ? firstSentence(comment.text, name) : undefined;
  }
  let end = line - 1; // the line after the comment, counted from 0
  while (end > 0 && isDecoration(lines[end - 1])) end--;
  const top = Math.max(0, end - FURTHEST);
  const isLine = (i: number) => !!marks.line?.test(lines[i].trim());
  /** Where the comments above it start. There can be two in a row: the first describes the whole, the second adds a detail. */
  const starts: number[] = [];
  for (let at = end; at > top && starts.length < 3; at = starts[0]) {
    let start = at;
    if (lines[at - 1].trimEnd().endsWith("*/")) {
      do start--; while (start > top && !lines[start].includes("/*"));
      if (!/^\s*\/\*/.test(lines[start])) break; // it stands behind code, or goes on too long
    } else if (!starts.length) while (start > top && isLine(start - 1)) start--;
    if (start === at) break;
    starts.unshift(start);
  }
  const declared = lines.slice(line - 1, line + 5).join(" ").slice(0, 600);
  for (const start of starts) {
    // With another name than the file, only a real description counts, "/** … */" or "/// …". A loose note is about a detail.
    if (!sameName && !["go", "ruby"].includes(language) && !/^\s*(\/\*\*|\/\/\/)/.test(lines[start])) continue;
    const comment = commentAt(lines.slice(start, Math.min(end, start + MOST_LINES)), 0, marks);
    // "`cache` is passed in by the server" explains one of the things the function gets.
    const subject = /^[\s*]*`(\w{1,60})`/.exec(comment?.text.find((l) => /\w/.test(l))?.slice(0, 200) ?? "")?.[1];
    if (!comment || (subject && new RegExp(`\\(.*\\b${subject}\\b`).test(declared))) continue;
    const about = firstSentence(comment.text, name);
    if (about) return about;
  }
  return undefined;
}

/** "password: hunter22", "the API key = …", "the password is hunter22" */
const TELLS_A_SECRET = /\b(pass(word|wd|phrase|code)?|pwd|secret|token|(api|access|private|account|auth)[ _-]?key|credentials?)\b[^\p{L}\p{N}\s:=]{0,3}\s{0,5}([:=]|(is|are)\s{1,5}\S*\d)|\[hidden\]/iu;

/** Nothing rather than half a password: this sentence is shown, and the AI may read it. */
const tellsASecret = (text: string) => TELLS_A_SECRET.test(text) || hideSecrets(text) !== text;

const LABEL = /^(title|name|file ?name|file|module|project|author|date|created|version|description|purpose|summary) ?: ?(?=\S)/i;
/** "Title: Fixture sets", "Author: Kim" and "Description: Which samples belong together." Of a list like that, only the description counts, or else the title. */
function belowLabels(lines: string[]): string[] {
  const first = lines.findIndex((l) => /[\p{L}\p{N}]/u.test(l));
  if (first < 0 || !LABEL.test(lines[first])) return lines;
  let end = first;
  while (end < lines.length && LABEL.test(lines[end])) end++;
  const labelled = lines.slice(first, end), told = labelled.findIndex((l) => /^(description|purpose|summary)/i.test(l)), at = told < 0 ? labelled.findIndex((l) => /^title/i.test(l)) : told;
  return at < 0 ? lines : [labelled[at].replace(LABEL, ""), ...(at === labelled.length - 1 ? [] : [""]), ...lines.slice(end)];
}

/** The first sentence that says something, from the lines of one comment. */
function firstSentence(comment: string[], name: string): string | undefined {
  const unframed = comment.map((l) => l.slice(0, 1000).trim().replace(/^\*(?=[^\s*])([^*]+)(?<![\s/])\*$/, "$1").replace(/^\*+(?!\*)\s?/, "").replace(/\s\*+$/, "").replace(/^\|(?=\s)/, "").trim()); // Laravel draws a line of "|" in front
  const written = belowLabels(unframed);
  const isTemplate = written.some((l) => TEMPLATE.test(l));
  if (isTemplate) for (const [i, l] of written.entries()) if (TEMPLATE.test(l) || TEMPLATE_FACT.test(l)) written[i] = "";
  if (written.some((l) => SMALL_PRINT.test(l) || /^<reference\b/.test(l))) return undefined;
  // Here the quotes and marks around a password are still there, which is how it's recognized.
  const lines = hideSecrets(written.join("\n")).split("\n");
  const paragraphs: string[] = [];
  let open = "";
  let inTag = false;
  const close = () => {
    if (open) paragraphs.push(open);
    open = "";
  };
  for (const line of withShortLists(lines)) {
    const readOn = READ_ON.test(line);
    if (readOn && ONLY_NAMES.test(open.trim())) open = "";
    if (readOn || TOOL_LINE.test(line) || SIGNED.test(line)) {
      close();
      continue;
    }
    const text = line.replace(/^[@\\](file|fileoverview|overview|brief|summary|description)\b:?\s*/, "");
    const isTag = /^(?:\*\s+)?([@\\]\w|<(param|typeparam|returns|exception)\b)/.test(text);
    if (/^<(\/summary|remarks|example)\b/.test(text)) {
      close(); // C# puts what follows right below it
      inTag = false;
    }
    if (!/[\p{L}\p{N}]/u.test(text) || isTag) {
      close();
      inTag = isTag; // a tag such as "@param" goes on until the next empty line
    } else if (/^\$ \S/.test(text)) {
      close(); // a command to type, and often a line that leads to it: "then, with Node.js 22:"
      if (/^[^.!?]*(\.\S[^.!?]*)*:$/.test(paragraphs.at(-1)?.slice(-200) ?? "")) paragraphs.pop();
    } else if (!inTag && open.length < 2000) {
      if (/^[-*•] /.test(text)) close(); // every item of a list stands on its own
      open += ` ${text}`;
      if (text.endsWith(":")) close(); // an example or a list follows
    }
  }
  close();
  for (const paragraph of paragraphs) {
    const text = plain(paragraph, name);
    if (SAME_EVERYWHERE.test(text)) return undefined;
    if (FOR_TOOLS.test(text.replace(/^<(?=auto-?generated\b)/i, "")) || LIST_OF_PARTS.test(text) || TO_DO_FIRST.test(text) || looksLikeCode(text) || !saysSomething(text)) continue;
    const first = sentence(text);
    const shown = clip(first, LONGEST);
    if (saysSomething(first) && !tellsASecret(shown) && hideSecrets(first) === first) return shown;
  }
  return undefined;
}

/** "This quiz tests:" says little without the few words below it, "- Generics" and "- Traits". A longer list stays out. */
function withShortLists(lines: string[]): string[] {
  const all: string[] = [];
  for (let at = 0; at < lines.length; at++) {
    const items: string[] = [];
    if (/\p{L}.*:$/u.test(lines[at])) for (let next = at + 1; /^[-*•] /.test(lines[next] ?? ""); next++) items.push(lines[next].slice(2).replace(/[.,;]$/, "").trim());
    const isShort = items.length > 1 && items.length <= 5 && items.every((item) => /^\p{L}[\p{L}\p{N}' -]*$/u.test(item) && item.split(" ").length <= 4) && !/\S/.test(lines[at + items.length + 1] ?? "");
    all.push(isShort ? `${lines[at]} ${items.slice(0, -1).join(", ")} and ${items.at(-1)}.` : lines[at]);
    if (isShort) at += items.length;
  }
  return all;
}

/**
 * Tags that can stand without a closing one, or have it in another paragraph. Any other name in "<…>" is a word of the
 * author's, unless it's closed or has settings: "packages/<name>/index.ts", "draws a <select>".
 */
const LOOKS = new Set("blockquote br center dd details div dl dt example h1 h2 h3 h4 h5 h6 hr img inheritdoc li list ol p para picture pre remarks summary table tbody td th thead tr ul value".split(" "));
/** "<" and ">" that belong to the text, while the tags are taken out. No text has these two signs. */
const [LESS, MORE] = ["\uE000", "\uE001"];
const keepSigns = (text: string) => text.replace(/</g, LESS).replace(/>/g, MORE);
/** Next to other words, a picture is a logo or a badge such as "build passing", mostly with a link around it. */
const PICTURE = /\[!\[([^[\]]{0,120})\]\([^()\s]{0,400}(?: "[^"()]{0,100}")?\)\]\([^()\s]{0,400}\)|!\[([^[\]]{0,120})\]\([^()\s]{0,400}(?: "[^"()]{0,100}")?\)/g;

function withoutTags(text: string): string {
  return text
    // C# writes "Policy{TResult}" there for "Policy<TResult>".
    .replace(/<(?:see|seealso|paramref|typeparamref|c)\s+\w+="(?:\w:)?([^"<>]{1,80})"\s*\/?>/g, (_, it: string) => keepSigns(it.replace(/\{/g, "<").replace(/\}/g, ">")))
    .replace(/`[^`]{1,200}`/g, keepSigns)
    .replace(/<(\/?)([a-z][a-z0-9-]{0,20})(\s[^<>]{0,300})?\/?>/g, (tag, closes: string, name: string, more = "") =>
      closes || LOOKS.has(name) || more.includes("=") || text.includes(`</${name}>`) ? " " : tag)
    .replace(/&(#39|[a-z]{2,6});/g, (sign) => keepSigns(SIGNS[sign] ?? sign))
    .replaceAll(LESS, "<").replaceAll(MORE, ">");
}

/** Without the marks of HTML, Markdown and documentation tools. */
function plain(text: string, name = ""): string {
  const words = text.replace(PICTURE, " ");
  // A title can also be nothing but the logo.
  const tidy = withoutTags(/\p{L}/u.test(words.replace(/<[^<>]*>/g, "")) ? words : text.replace(PICTURE, "$1$2"))
    .replace(/\{@\w{1,12} ([^{}]{1,100})\}/g, "$1")
    .replace(/:\w{1,12}:`~?(?:[\w.]{0,80}\.)?([\w ]{1,60})`/g, "$1")
    .replace(/!?\[([^[\]]{0,120})\]\([^()\s]{0,200}\)/g, "$1")
    .replace(/\{([^{}]{1,100})\}\[[^[\]\s]{1,200}\]/g, "$1") // Ruby's links: {the rules}[https://…]
    .replace(/[`]+|\*\*|__(?=\w)|(?<=\w)__/g, "")
    .replace(/(?<![^\s("'])([*+])([\w.:?]{1,60})\1(?![^\s)"'.,:;])/g, "$2") // *not*, and Ruby's +name+
    .replace(/\s+/g, " ")
    .replace(/ ([.,;])(?= |$)/g, "$1")
    .trim()
    .replace(/^[-=•]+ /, "");
  // "cart.js - keeps what you want to buy"
  return name && tidy.toLowerCase().startsWith(name.toLowerCase()) ? tidy.slice(name.length).replace(/^\s*[-–—:]+\s*/, "").trim() : tidy;
}

const looksLikeCode = (text: string) => (text.match(/ --?[a-z]/g)?.length ?? 0) >= 3 || /\b(the following|as follows)\s*([:.]|$)|^(import|require) .{0,300}["']|^from \S+ import |[;{}]$|=>|\w:: |^[@$\w.]+\(.*\)$|^(import|const|let|var|return|function|def|class|public|private|using|if|for|while|SELECT|CREATE|DROP)\b.*[({=;]|^\[\w+(\(.*\))?\] ?(\[|public|private|internal)\b/.test(text);
/** At least three words, and not only an address or a path. Or as much in a language that writes them without spaces. */
const saysSomething = (text: string) => text.split(/\s+/).filter((word) => /\p{L}{2}/u.test(word)).length >= 3 || /[\p{Lo}]{6,}/u.test(text);

function sentence(text: string): string {
  const ends = [];
  for (const stop of text.matchAll(/[.!?](?=\s+["'(]?[\p{Lu}\p{N}]|\s*$)|[。！？]/gu)) {
    if (/\b(e\.g|i\.e|etc|vs|approx|no|mr|ms|dr|st)$/i.test(text.slice(Math.max(0, stop.index - 7), stop.index))) continue;
    if (ends.push(stop.index + 1) === 2) break;
  }
  // "The outbox (see DESIGN.md)." is only a title. What it does comes after it.
  const words = text.slice(0, ends[0]).replace(/\([^()]{0,100}\)/g, "").match(/\p{L}{2,}/gu)?.length ?? 0;
  const isTitle = words > 0 && words <= 3 && !/\p{Lo}/u.test(text.slice(0, ends[0]));
  const end = (isTitle ? ends[1] : ends[0]) ?? text.length;
  const whole = text.slice(0, end).trim().replace(/[\s:;,–—-]+$/, "");
  const first = /^\p{Ll}+(?= )/u.exec(whole)?.[0];
  const capital = first && !/^(npm|npx|pnpm|yarn)$/.test(first) ? whole[0].toUpperCase() + whole.slice(1) : whole;
  return /[.!?。！？…]$/.test(capital) ? capital : `${capital}.`;
}

/** The first heading of a document. */
/** Headings that half of all notebooks have. They're about one part, and not about the whole. */
const SAME_IN_NOTEBOOKS = /^#{1,3}\s+(\d[\d.]*\s+)?(setup|imports?|import(ing)? (the )?(libraries|modules|packages|dependencies)|introduction|overview|install(ation|ing)?( .{1,30})?|requirements|prerequisites|(table of )?contents|toc)\W*$/i;
/** Some notebooks have their title in bold: "**Chapter 1 – The landscape**". With a full stop it's a remark. */
const BOLD_TITLE = /^\s*\*\*([^*]{1,90}[^*\s.:!,;])\*\*\s*$/;

/** A notebook is JSON with pieces of text and code. A "#" is a heading in the text, and a comment in the code. */
function titleOfNotebook(content: string): string | undefined {
  try {
    const cells = (JSON.parse(content) as { cells?: { cell_type?: unknown; source?: unknown }[] }).cells ?? [];
    const texts = cells.filter((c) => c.cell_type === "markdown").slice(0, 10).map((c) => (Array.isArray(c.source) ? c.source.join("") : String(c.source ?? "")));
    const lines = texts.join("\n").slice(0, TOP_OF_A_PAGE).split("\n");
    return titleOfDocument(lines.map((l) => (SAME_IN_NOTEBOOKS.test(l.trim()) ? "" : l.replace(BOLD_TITLE, "# $1"))).join("\n"));
  } catch {
    return undefined; // an empty or broken notebook, which is no reason to stop
  }
}

/** The name of a part that many documents have. The file's own name says more: "accordion.md" starts with "Usage". */
export const isAnyTitle = (title: string) => /^((table of )?contents?|index|(basic |example )?usage|overview|examples?|input|output|description|summary|introduction|(bug )?fixes|(minor |major |patch )?changes|features|title( here)?|process|how-to at a glance|notes?|read ?me)[:.!]?$/i.test(title);

function titleOfDocument(top: string): string | undefined {
  const lines = top.replace(/^\uFEFF/, "").split("\n").map((l) => l.trim().slice(0, 1000));
  let i = 0;
  let inFront: string | undefined;
  if (lines[0] === "---") {
    i = lines.indexOf("---", 1) + 1 || lines.length;
    // Only the document's own description: one with spaces before it belongs to something else, like a link.
    const own = top.split("\n").slice(1, i).find((l) => l.startsWith("description: ")), title = lines.slice(1, i).find((l) => /^title: *\S/.test(l));
    const written = (setting = "") => titleFrom(setting.slice(setting.indexOf(":") + 1).trim().replace(/^["']|["']$/g, ""));
    const called = written(title), says = written(own);
    inFront = called && !(says && isAnyTitle(called)) ? called : says;
  }
  let isCode = false;
  for (; i < lines.length; i++) {
    if (/^(```|~~~)/.test(lines[i])) isCode = !isCode;
    if (isCode) continue;
    if (inFront && !/^(#\s|<h1\b)/i.test(lines[i])) continue; // what stands at the top says more than a heading halfway
    const heading = /^#{1,3}\s+(\S.*)$/.exec(lines[i])?.[1] ?? (/^<h1\b/i.test(lines[i]) ? lines[i] : /^(={4,}|~{4,})$/.test(lines[i + 1] ?? "") ? lines[i] : "");
    const title = titleFrom(heading.replace(/\s#+$/, ""));
    // Every chapter of "You Don't Know JS" has the name of the book on its first line, and its own on the second.
    const chapter = /^#\s/.test(lines[i]) && /^#\s/.test(lines[i + 1] ?? "") ? titleFrom(lines[i + 1].replace(/^#\s+|\s#+$/g, "")) : undefined;
    if (title) return chapter ?? title;
  }
  return inFront;
}

const titleFrom = (written: string) => {
  // "Class not fully defined {#class-not-fully-defined}" ends with the address of the heading. Some write "{ #first-steps }".
  const title = plain(hideSecrets(written.replace(/\s\{\s?#[\w:.-]{1,200}\s?\}\s{0,9}$/, "")));
  return /\p{L}/u.test(title) && !/\{\{|\{%/.test(title) && !tellsASecret(title) ? clip(title, 90) : undefined; // "{{ page.title }}" is filled in later
};

const SIGNS: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ", "&middot;": "·", "&ndash;": "–", "&mdash;": "—" };

/** "{{ title }}", "<%= title %>", "%VITE_APP_NAME%" and ASP.NET's "@ViewBag.Title" are filled in later. */
const TO_FILL_IN = /[{}]|<[\w%?]|%[\w.]+%|@(View|Model|Html|\()/;

/** What a web page is called in the browser's tab. */
function titleOfPage(top: string): string | undefined {
  // In ASP.NET and Ruby on Rails the title stands in the layout, and every page says what goes there.
  const given = /\bView(?:Data\["Title"\]|Bag\.Title)\s?=\s?"([^"\n]{1,200})"|<PageTitle>([^<@\n]{1,200})<\/PageTitle>|<%=? ?(?:title|content_for[ (]:title,) ?\(?["']([^"'#\n]{1,200})["']/.exec(top);
  const said = (given?.[1] ?? given?.[2] ?? given?.[3])?.trim();
  if (said && /^(index|create|edit|delete|details|list|view)$/i.test(said)) return undefined; // Visual Studio wrote that
  if (said) return /\p{L}/u.test(said) && !tellsASecret(said) ? clip(said, 90) : undefined;
  const start = top.search(/<title[\s>]/i);
  if (start < 0) return undefined;
  const from = top.indexOf(">", start) + 1;
  const to = top.indexOf("</", from);
  if (!from || to < 0 || to - from > 400) return undefined;
  const title = top.slice(from, to).replace(/&(#39|\w{2,6});/g, (sign) => SIGNS[sign] ?? sign).replace(/\s+/g, " ").trim();
  return /\p{L}/u.test(title) && !TO_FILL_IN.test(title) && !tellsASecret(title) ? clip(title, 90) : undefined;
}
