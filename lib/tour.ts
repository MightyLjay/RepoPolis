// What an answer looks like, whoever made it: some text, stops to visit in the city, and a diagram.
import { onLines } from "./long-names.ts";
import type { CodeSymbol, Edge, RepoFile, RepoMap } from "./types.ts";
import { namesOfFiles } from "./words.ts";

export interface Stop {
  path: string;
  /** The file's role in plain English, such as "The cashier". */
  title: string;
  caption: string;
}

export interface Diagram {
  boxes: { id: string; label: string; path?: string }[];
  arrows: { from: string; to: string; label: string }[];
}

export interface Answer {
  question: string;
  text: string;
  stops: Stop[];
  diagram: Diagram | null;
  /** "search" means no AI was used, only names and roads from the map. */
  by: "ai" | "search";
  /** The number under which our server saved it, for short links. */
  id?: string;
}

export const ANSWER_ID = /^\d{1,4}-[0-9a-f]{24}$/;

/** The open stop of a tour, together with the answer it belongs to. */
export interface TourStop {
  answer: Answer;
  index: number;
}

/**
 * Which stop of this answer is open. Null when none is, or when the number was kept from another answer:
 * a new question during a tour must not open at a stop the new answer doesn't have.
 */
export function stopOf(answer: Answer | null, at: TourStop | null): number | null {
  return answer && at?.answer === answer && at.index >= 0 && at.index < answer.stops.length ? at.index : null;
}

export const LIMITS = { question: 300, text: 1500, title: 60, caption: 420, stops: 8, boxes: 10, arrows: 14, label: 60 };

/**
 * Checks an answer from outside, such as the AI or a shared link. Files that aren't on the map are
 * dropped, and anything too long is cut. Returns null when nothing useful is left.
 */
export function checkAnswer(raw: unknown, onMap: (path: string) => boolean): Answer | null {
  if (!isObject(raw)) return null;
  const text = clip(raw.text, LIMITS.text);
  const seen = new Set<string>();
  const stops = list(raw.stops, LIMITS.stops * 2).flatMap((s) => {
    const path = isObject(s) ? cleanPath(s.path) : "";
    if (!path || !onMap(path) || seen.has(path)) return [];
    seen.add(path);
    const title = clip((s as Stop).title, LIMITS.title) || path.split("/").pop()!;
    return [{ path, title, caption: clip((s as Stop).caption, LIMITS.caption) }];
  }).slice(0, LIMITS.stops);
  if (!text && !stops.length) return null;
  return {
    question: clip(raw.question, LIMITS.question), text, stops, diagram: checkDiagram(raw.diagram, onMap), by: raw.by === "search" ? "search" : "ai",
    ...(typeof raw.id === "string" && ANSWER_ID.test(raw.id) ? { id: raw.id } : {}),
  };
}

function checkDiagram(raw: unknown, onMap: (path: string) => boolean): Diagram | null {
  if (!isObject(raw)) return null;
  const boxes: Diagram["boxes"] = [];
  for (const b of list(raw.boxes, LIMITS.boxes)) {
    if (!isObject(b)) continue;
    const id = clip(b.id, 40), label = clip(b.label, LIMITS.label), path = cleanPath(b.path);
    if (id && label && !boxes.some((other) => other.id === id)) boxes.push({ id, label, ...(path && onMap(path) ? { path } : {}) });
  }
  const has = (id: unknown) => boxes.some((b) => b.id === id);
  const arrows = list(raw.arrows, LIMITS.arrows).flatMap((a) => (isObject(a) && has(a.from) && has(a.to) && a.from !== a.to ? [{ from: a.from as string, to: a.to as string, label: clip(a.label, LIMITS.label) }] : []));
  return boxes.length > 1 && arrows.length ? { boxes, arrows } : null;
}

/**
 * The function that a stop's caption is about: the first one of this file that it names. Whoever looks inside wants to see
 * that one. A name that could be an ordinary word, like "add", only counts with its line or its brackets: "add()".
 */
export function pieceInCaption(caption: string, { symbols = [] }: Pick<RepoFile, "symbols">): CodeSymbol | undefined {
  const named = (name: string) => symbols.find((s) => s.name === name);
  // "Look at saved_by? on line 160." Some names have more than letters in them. And 'the form called "pay" on line 190' is called "form#pay".
  for (const [, name, line] of caption.matchAll(/([^\s`"'(]+)[`"']? on line (\d+)/g)) {
    const at = symbols.filter((s) => s.line === Number(line)), piece = at.find((s) => s.name === name) ?? at.find((s) => s.kind === "part") ?? named(name);
    if (piece) return piece;
  }
  // "It holds 12 named pieces, such as a and b." and "It holds a and b." only list what's there.
  const said = caption.replace(/\b(?:It|Its code) holds (?:[\d,]+ named pieces, such as )?[^ .]+(?: and [^ .]+)?\./, " ");
  // Not the "useCart" of "useCart.ts" or "hooks/useCart".
  for (const [, name, brackets] of said.matchAll(/(?<![\p{L}\p{N}_$/-])([\p{L}_$][\p{L}\p{N}_$]*)(?![\p{L}\p{N}_$]|[./-][\p{L}\p{N}_$])(\(\)?)?/gu)) {
    const piece = brackets || isCodeName(name) ? named(name) : undefined;
    if (piece) return piece;
  }
  return undefined;
}

/** "resetPassword", "reset_password" and "HTMLParser" can't be ordinary words. */
const isCodeName = (word: string) => /\p{Ll}\p{Lu}|\p{Lu}{2}\p{Ll}|[_$\p{N}]/u.test(word);

/** How to draw a diagram: from the top or from the left, long names on several lines, and with or without words on its arrows. */
export interface Drawing {
  direction?: "TD" | "LR";
  narrow?: boolean;
  /** This word isn't written on the arrows: the panel explains it once, below the drawing. */
  without?: string;
  /** Boxes with less room around and between them. */
  tight?: boolean;
}

/** Letters that Mermaid draws as they are. File names have brackets, "$", "@" and "=" in them too: "posts/[id].tsx", "$user.tsx". */
const NOT_DRAWN = /[^\p{L}\p{N}\p{Extended_Pictographic} .,:;!?'()/_+&\-[\]{}$@=~#%`]/gu;
/** Some of those mean something to Mermaid together: "%%" a comment, "#35;" and "&lt;" another letter, and "`" at the start other rules. */
const HAS_MEANING = /%(?=[%{])|[#&](?=#?\w+;)|^[\s`]+/g;

/**
 * Writes the diagram in Mermaid's language. We build it ourselves from checked parts, so a strange
 * label can't break the drawing or sneak anything into the page.
 */
export function toMermaid({ boxes, arrows }: Diagram, { direction = "TD", narrow, without }: Drawing = {}): string {
  const name = (id: string) => `n${boxes.findIndex((b) => b.id === id)}`;
  const safe = (text: string) => text.replace(NOT_DRAWN, " ").replace(HAS_MEANING, " ").replace(/\s+/g, " ").trim() || "?";
  return [
    `flowchart ${direction}`,
    ...boxes.map((b) => `  ${name(b.id)}["${narrow ? onLines(safe(b.label), 12).join("<br/>") : safe(b.label)}"]`),
    ...arrows.map((a) => `  ${name(a.from)} -->${a.label && a.label !== without ? `|"${safe(a.label)}"|` : ""} ${name(a.to)}`),
  ].join("\n");
}

/** The word that most arrows say, and what to write below a drawing that leaves it out. Nothing when that would save no room or be unclear. */
export function commonWord({ arrows }: Diagram): { word: string; meaning: string } | undefined {
  const times = new Map<string, number>();
  for (const { label } of arrows) times.set(label, (times.get(label) ?? 0) + 1);
  const [word, most] = [...times].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  if (!most || times.has("") || (times.size > 1 && most < 2)) return; // an arrow that never had a word would seem to mean this one
  return { word, meaning: `${times.size > 1 ? "An arrow without a word" : "Every arrow"} means “${word}”.` };
}

/** How many rows of boxes a drawing gets: the longest way along its arrows. An arrow that closes a circle is drawn upwards. */
export function rowsOf({ boxes, arrows }: Diagram): number {
  const leads = new Map(boxes.map((b) => [b.id, new Set<string>()])), down = new Map(boxes.map((b) => [b.id, new Set<string>()]));
  for (const { from, to } of arrows) if (from !== to && leads.has(to)) leads.get(from)?.add(to);
  const seen = new Set<string>(), around = new Set<string>();
  const walk = (id: string) => {
    seen.add(id);
    around.add(id);
    for (const to of leads.get(id)!) {
      if (around.has(to)) down.get(to)!.add(id);
      else down.get(id)!.add(to);
      if (!seen.has(to)) walk(to);
    }
    around.delete(id);
  };
  for (const { id } of boxes) if (!seen.has(id)) walk(id);
  const rows = new Map<string, number>();
  const below = (id: string): number => {
    if (!rows.has(id)) rows.set(id, 1 + Math.max(0, ...[...down.get(id)!].map(below)));
    return rows.get(id)!;
  };
  return Math.max(0, ...boxes.map((b) => below(b.id)));
}

const VERBS: Record<Edge["type"], string> = { import: "uses", link: "links to", media: "shows" };

/** A diagram made from the real roads between these files. */
export function diagramOf(stops: Stop[], { files, edges }: Pick<RepoMap, "files" | "edges">): Diagram | null {
  const paths = new Set(stops.map((s) => s.path));
  const arrows = edges.filter((e) => paths.has(e.from) && paths.has(e.to) && e.from !== e.to).slice(0, LIMITS.arrows).map((e) => ({ from: e.from, to: e.to, label: e.asks ? "asks" : VERBS[e.type] }));
  const used = new Set(arrows.flatMap((a) => [a.from, a.to]));
  const names = namesOfFiles(stops.map((s) => s.path), files);
  const boxes = stops.filter((s) => used.has(s.path)).map((s) => ({ id: s.path, label: names.get(s.path)!, path: s.path }));
  return arrows.length ? { boxes, arrows } : null;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const list = (x: unknown, most: number): unknown[] => (Array.isArray(x) ? x.slice(0, most) : []);
const cleanPath = (x: unknown) => (typeof x === "string" ? x.trim().replace(/^[`"']|[`"']$/g, "").replace(/^\.?\//, "") : "");

/** Cuts at a word, and turns anything that isn't text into "". */
export function clip(x: unknown, longest: number): string {
  if (typeof x !== "string") return "";
  const text = x.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (text.length <= longest) return text;
  const cut = text.slice(0, longest - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), longest * 0.6))}…`;
}
