// Links to guided tours. A link holds the repo, the commit, and either the number of an answer our
// server saved (?tour=) or, when the server saves nothing, the whole tour itself (#tour=).
import { checkAnswer, type Answer } from "./tour.ts";
import type { RepoMap } from "./types.ts";

const FORMAT = 1;
/** An unpacked tour is a few kilobytes. Anything much bigger wasn't made by us. */
const LARGEST = 100_000;

/** The page of this repo at exactly this commit, so a tour still fits after the code changes. */
export function cityLink(origin: string, { owner, name, commit }: RepoMap["repo"]): string {
  return `${origin}/${owner}/${name}${commit ? `?ref=${commit}` : ""}`;
}

/** A link to this tour. Short when the server has saved the answer, long when it hasn't. */
export async function tourLink(origin: string, map: RepoMap, answer: Answer): Promise<string> {
  const city = cityLink(origin, map.repo);
  if (answer.id) {
    // The database may have been down when the answer was made, so check that it's really there.
    const saved = await fetch(savedTour(map, answer.id)).then((r) => r.ok, () => false);
    if (saved) return `${city}&tour=${answer.id}`;
  }
  return `${city}#tour=${await pack(answer)}`;
}

export type SharedTour = { answer: Answer; note: string } | { answer: null; note: string };

/** Opens the tour in this page's address. Returns null when there isn't one. */
export async function openSharedTour(map: RepoMap, id: string, hash: string): Promise<SharedTour | null> {
  const packed = /^#tour=([\w-]+)$/.exec(hash)?.[1];
  if (!id && !packed) return null;
  const broken = { answer: null, note: "The tour in this link couldn't be opened. Part of the link may be missing. You can still explore the city." };
  try {
    const raw = id ? await fetch(savedTour(map, id)).then((r) => (r.ok ? r.json() : null)) : await unpack(packed!);
    const paths = new Set(map.files.map((f) => f.path));
    const answer = checkAnswer(raw, (path) => paths.has(path));
    if (!answer) return broken;
    // Our links never put a number in the tour itself. One that does would make "Copy tour link" lead to another answer.
    if (!id) delete answer.id;
    // Nobody can change a saved answer, but its question is whatever a visitor typed, and that can steer the AI.
    // A tour inside a link can be edited by whoever sends it.
    const note = id
      ? "Someone asked this and shared the answer. The question is in their own words, and the AI wrote the answer from the code."
      : "Someone shared this tour with you. Its text is part of the link, so RepoPolis can't promise that it wasn't changed.";
    return { answer, note };
  } catch {
    return broken;
  }
}

const savedTour = ({ repo }: RepoMap, id: string) => `/api/tour?${new URLSearchParams({ owner: repo.owner!, name: repo.name, commit: repo.commit!, id })}`;

/** Squeezes a tour into letters that are safe in a link. */
export async function pack({ question, text, stops, diagram, by }: Answer): Promise<string> {
  const json = JSON.stringify({ format: FORMAT, question, text, stops, diagram, by });
  const bytes = await read(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw")), Infinity);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function unpack(packed: string): Promise<unknown> {
  const binary = atob(packed.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const json = new TextDecoder().decode(await read(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")), LARGEST));
  const tour = JSON.parse(json);
  if (tour?.format !== FORMAT) throw new Error("This link was made by another version.");
  return tour;
}

/** Reads a stream, and stops when it grows too big: a tiny link could unpack to gigabytes. */
async function read(stream: ReadableStream<Uint8Array>, most: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length;
    if (size > most) {
      await reader.cancel();
      throw new Error("This link holds too much.");
    }
    parts.push(next.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** What to paste in a README to show the badge. */
export function badgeMarkdown(origin: string, { owner, name }: RepoMap["repo"]): string {
  return `[![Explore this repo as a city](${origin}/badge/${owner}/${name}.svg)](${origin}/${owner}/${name})`;
}
