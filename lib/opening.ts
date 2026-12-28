// What the author wrote about a file: the first sentence of the comment it opens with, or the title of a document.
// A project can hold any text at all, so it's read line by line, only near the top, and comes out short and plain.
import { languageOf } from "./languages.ts";
import { isSupporting } from "./relevant.ts";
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
}
const SLASHES: Marks = { line: /^\/\/[/!]?/, blocks: [["/*", "*/"]] };
const HASH: Marks = { line: /^#(?!\[)/, blocks: [] };
const MARKS = new Map<string, Marks>([
  ...["javascript", "typescript", "tsx", "go", "java", "kotlin", "scala", "rust", "c", "cpp", "c_sharp", "swift", "dart", "css", "scss", "less"].map((l) => [l, SLASHES] as const),
  ...["ruby", "shell", "yaml", "toml", "docker", "make"].map((l) => [l, HASH] as const),
  ["python", { ...HASH, blocks: [['"""', '"""'], ["'''", "'''"]] }],
  ["php", { line: /^(\/\/|#(?!\[))/, blocks: SLASHES.blocks }],
  ["sql", { line: /^--/, blocks: SLASHES.blocks }],
  ...["vue", "svelte", "astro", "html"].map((l) => [l, { ...SLASHES, blocks: [...SLASHES.blocks, ["<!--", "-->"]] }] as [string, Marks]),
]);

/** Lines that come before the first comment without being code: `"use client"`, "#!/bin/bash", "<?php", "#pragma once". */
const BEFORE = /^(["']use \w+["'];?|#!.*|<\?php|---|<script[^>]*>|declare\(strict_types=1\);|#(ifndef|define|pragma)\b.*)$/;

/** The first real line of many files. A comment right above it is about the whole file. */
const OPENS = /^(import|from|use|using|package|namespace|module|require|require_relative|@?include|#include|name:|["']use )\b/;

const SMALL_PRINT = /copyright|\(c\) *\d{4}|©|licen[sc]ed? |@licen[sc]e|licen[sc]e\)|spdx-|all rights reserved|permission is hereby|created by .+ on /i;
/** Notes for tools, and to the author. */
const FOR_TOOLS = /^(\W*(es|js|ts|style|pretti|swift|bio|ox)(lint|hint|er|me)\b|prettier|istanbul|c8 |v8 |@?ts-|globals? |flake8|pylint|mypy|type:|noqa|vim?:|-\*-|(file)?encoding|coding[:=]|frozen_string|typed:|warn_indent|rubocop|shellcheck|nosec|webpack|@?jsx|<reference|#?(end)?region|(todo|fixme|hack|xxx|note)\b|syntax ?=|yaml-language|go:|\+build|source(mapping)?url|nolint|flow-typed|warning\b)/i;

/** The first sentence about this file, or undefined when its author didn't write one. */
export function openingWords(path: string, content: string, symbols: CodeSymbol[] = []): string | undefined {
  if (isSecretFile(path)) return undefined;
  const language = languageOf(path);
  if (language === "markdown") return titleOfDocument(content.slice(0, TOP_OF_A_PAGE));
  const title = language === "html" ? titleOfPage(content.slice(0, TOP_OF_A_PAGE)) : undefined;
  const marks = MARKS.get(language);
  if (title || !marks) return title;
  const name = path.slice(path.lastIndexOf("/") + 1);
  const main = mainSymbol(name, symbols);
  const top = fromTheTop(content.slice(0, TOP), marks, name, main, symbols);
  // A test's only function says what that one test does, in words that mean little without it.
  const sameName = !!main && bare(main.name) === bareBase(name);
  if (top || !main || (isSupporting(path) && !sameName)) return top;
  return aboveSymbol(content.split("\n"), main, language, marks, name, sameName);
}

/** The class or function a file is about: the one it's named after, or the only one. */
export function mainSymbol(fileName: string, symbols: CodeSymbol[]): CodeSymbol | undefined {
  const outer = outerSymbols(fileName, symbols);
  return outer.find((s) => bare(s.name) === bareBase(fileName)) ?? (outer.length === 1 ? outer[0] : undefined);
}

/** Never a real name. In code it can't read well, the parser sometimes takes one for a function. */
const KEYWORD = /^(if|else|for|while|switch|case|catch|return|function|class|do|try|new|in|of)$/;

const bare = (name: string) => name.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const bareBase = (fileName: string) => bare(fileName.replace(/(?<=.)\.[^]*$/, ""));

/** What a file holds at the top level. Ruby and C# wrap it in a module named after the project, so that one is opened. */
export function outerSymbols(fileName: string, symbols: CodeSymbol[]): CodeSymbol[] {
  let outer = symbols.filter((s) => !s.in && !KEYWORD.test(s.name));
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
    if (!line || BEFORE.test(line.slice(0, 200))) {
      i++;
      continue;
    }
    const comment = commentAt(lines, i, marks);
    if (!comment) return undefined; // here the code starts
    const isFirst = !seen;
    seen = true;
    i = comment.next;
    // Right above one of several functions, it's about that function only.
    const below = symbols.find((s) => s.line >= i + 1 && s.line <= i + 3 && lines.slice(i, s.line - 1).every(isDecoration));
    // And further down, a comment that touches a line of code is about that line.
    const aboutALine = below ? below !== main : !isFirst && !!lines[i]?.trim() && !OPENS.test(lines[i].trim().slice(0, 200));
    const about = aboutALine ? undefined : firstSentence(comment.text, name);
    if (about) return about;
  }
  return undefined;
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
const MOST_LINES = 80;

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
  let start = end;
  const isLine = (i: number) => !!marks.line?.test(lines[i].trim());
  if (end > 0 && lines[end - 1].trimEnd().endsWith("*/")) {
    do start--; while (start > 0 && start > end - MOST_LINES && !lines[start].includes("/*"));
  } else while (start > 0 && start > end - MOST_LINES && isLine(start - 1)) start--;
  // With another name than the file, only a real description counts, "/** … */" or "/// …". A loose note is about a detail.
  if (!sameName && !["go", "ruby"].includes(language) && !/^\s*(\/\*\*|\/\/\/)/.test(lines[start] ?? "")) return undefined;
  const comment = start < end ? commentAt(lines.slice(start, end), 0, marks) : null;
  return comment ? firstSentence(comment.text, name) : undefined;
}

/** The first sentence that says something, from the lines of one comment. */
function firstSentence(comment: string[], name: string): string | undefined {
  const lines = comment.map((l) => l.slice(0, 1000).trim().replace(/^\*+(?!\*)\s?/, "").trim());
  if (lines.some((l) => SMALL_PRINT.test(l))) return undefined;
  const paragraphs: string[] = [];
  let open = "";
  let inTag = false;
  const close = () => {
    if (open) paragraphs.push(open);
    open = "";
  };
  for (const line of lines) {
    const text = line.replace(/^[@\\](file|fileoverview|overview|brief|summary|description)\b:?\s*/, "");
    const isTag = /^[@\\]\w/.test(text);
    if (!/[\p{L}\p{N}]/u.test(text) || isTag) {
      close();
      inTag = isTag; // a tag such as "@param" goes on until the next empty line
    } else if (!inTag && open.length < 2000) {
      open += ` ${text}`;
      if (text.endsWith(":")) close(); // an example or a list follows
    }
  }
  close();
  for (const paragraph of paragraphs) {
    const text = plain(paragraph, name);
    if (FOR_TOOLS.test(text) || looksLikeCode(text) || !saysSomething(text)) continue;
    const first = sentence(hideSecrets(text));
    if (saysSomething(first)) return clip(first, LONGEST);
  }
  return undefined;
}

/** Without the marks of HTML, Markdown and documentation tools. */
function plain(text: string, name = ""): string {
  const tidy = text
    .replace(/<(see|paramref|c)\s+\w+="(?:\w:)?([^"<>]{1,80})"\s*\/?>/g, "$2")
    .replace(/<\/?[a-z][a-z0-9]{0,11}(\s[^<>]{0,80})?\/?>/g, " ")
    .replace(/\{@\w{1,12} ([^{}]{1,100})\}/g, "$1")
    .replace(/:\w{1,12}:`~?(?:[\w.]{0,80}\.)?([\w ]{1,60})`/g, "$1")
    .replace(/!?\[([^[\]]{0,120})\]\([^()\s]{0,200}\)/g, "$1")
    .replace(/[`]+|\*\*|__(?=\w)|(?<=\w)__/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-=•]+ /, "");
  // "cart.js - keeps what you want to buy"
  return name && tidy.toLowerCase().startsWith(name.toLowerCase()) ? tidy.slice(name.length).replace(/^\s*[-–—:]+\s*/, "").trim() : tidy;
}

const looksLikeCode = (text: string) => /[;{}]$|=>|\w:: |^[@$\w.]+\(.*\)$|^(import|const|let|var|return|function|def|class|public|private|using|if|for|while|SELECT|CREATE|DROP)\b.*[({=;]/.test(text);
/** At least three words, or as much in a language that writes them without spaces. */
const saysSomething = (text: string) => (text.match(/\p{L}{2,}/gu)?.length ?? 0) >= 3 && !/^https?:\S+$/.test(text) || /[\p{Lo}]{6,}/u.test(text);

function sentence(text: string): string {
  let end = text.length;
  for (const stop of text.matchAll(/[.!?](?=\s+["'(]?[\p{Lu}\p{N}]|\s*$)|[。！？]/gu)) {
    if (/\b(e\.g|i\.e|etc|vs|approx|no|mr|ms|dr|st)$/i.test(text.slice(Math.max(0, stop.index - 7), stop.index))) continue;
    end = stop.index + 1;
    break;
  }
  const whole = text.slice(0, end).trim().replace(/[\s:;,–—-]+$/, "");
  const first = /^\p{Ll}+(?= )/u.exec(whole)?.[0];
  const capital = first && !/^(npm|npx|pnpm|yarn)$/.test(first) ? whole[0].toUpperCase() + whole.slice(1) : whole;
  return /[.!?。！？…]$/.test(capital) ? capital : `${capital}.`;
}

/** The first heading of a document. */
function titleOfDocument(top: string): string | undefined {
  const lines = top.replace(/^\uFEFF/, "").split("\n").map((l) => l.trim().slice(0, 400));
  let i = 0;
  let inFront = "";
  if (lines[0] === "---") {
    for (i = 1; i < lines.length && lines[i] !== "---"; i++) inFront ||= /^title: *(\S.*)$/.exec(lines[i])?.[1].replace(/^["']|["']$/g, "") ?? "";
    i++;
  }
  let isCode = false;
  for (; i < lines.length; i++) {
    if (/^(```|~~~)/.test(lines[i])) isCode = !isCode;
    if (isCode) continue;
    if (inFront && !/^(#\s|<h1\b)/i.test(lines[i])) continue; // the title at the top says more than a heading halfway
    const heading = /^#{1,3}\s+(\S.*)$/.exec(lines[i])?.[1] ?? (/^<h1\b/i.test(lines[i]) ? lines[i] : /^(={4,}|~{4,})$/.test(lines[i + 1] ?? "") ? lines[i] : "");
    const title = plain(heading.replace(/\s#+$/, ""));
    if (/\p{L}/u.test(title)) return clip(hideSecrets(title), 90);
  }
  return /\p{L}/u.test(inFront) ? clip(hideSecrets(plain(inFront)), 90) : undefined;
}

const SIGNS: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ", "&middot;": "·", "&ndash;": "–", "&mdash;": "—" };

/** What a web page is called in the browser's tab. */
function titleOfPage(top: string): string | undefined {
  const start = top.search(/<title[\s>]/i);
  if (start < 0) return undefined;
  const from = top.indexOf(">", start) + 1;
  const to = top.indexOf("</", from);
  if (!from || to < 0 || to - from > 400) return undefined;
  const title = top.slice(from, to).replace(/&(#39|\w{2,6});/g, (sign) => SIGNS[sign] ?? sign).replace(/\s+/g, " ").trim();
  return /\p{L}/u.test(title) && !/[{}]/.test(title) ? clip(hideSecrets(title), 90) : undefined; // "{{ title }}" is filled in later
}
