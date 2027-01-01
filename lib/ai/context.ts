// Gathers what the AI needs to see for each task, and nothing more. This runs on our server for
// GitHub repos. For a picked folder it runs in the browser, so only these parts ever leave the computer.
import { z } from "zod";
import { besideTheCode, isUnread } from "../files.ts";
import { Problem } from "../problem.ts";
import { filesToExplain, TOGETHER } from "../purpose.ts";
import { stepsIn } from "../readme.ts";
import { relevantFiles, wordsIn } from "../relevant.ts";
import { hideSecrets, isSecretFile } from "../secrets.ts";
import type { RepoFile, RepoMap } from "../types.ts";

/** Returns the text of a file, or fails when it can't be read. */
export type ReadFile = (path: string) => Promise<string>;

/** Why the AI isn't asked about a file. The message is for the visitor. */
export class NotSent extends Problem {
  constructor(message: string, status = 422) {
    super(message, status);
  }
}

// The free tier allows a limited number of words per minute, so every part has a ceiling.
const MAX = { files: 220, names: 8, uses: 6, excerpts: 6, excerpt: 6000, explain: 24000, readme: 2500, districts: 80, samples: 10 };

const fileFacts = z.object({
  path: z.string().max(400),
  lines: z.number(),
  usedBy: z.number(),
  names: z.array(z.string().max(120)).max(40),
  uses: z.array(z.string().max(400)).max(20),
});
export type FileFacts = z.infer<typeof fileFacts>;

// Folder maps arrive from the browser, so these shapes are also the check on the server.
export const askContext = z.object({
  project: z.string().max(200),
  files: z.array(fileFacts).max(MAX.files + 20),
  excerpts: z.array(z.object({ path: z.string().max(400), text: z.string().max(MAX.excerpt + 200) })).max(MAX.excerpts),
});
export const explainContext = z.object({
  project: z.string().max(200),
  file: fileFacts,
  usedBy: z.array(z.string().max(400)).max(20),
  text: z.string().max(MAX.explain + 200),
});
export const namesContext = z.object({
  project: z.string().max(200),
  readme: z.string().max(MAX.readme + 200),
  districts: z.array(z.object({ path: z.string().max(400), files: z.number(), languages: z.array(z.string().max(40)).max(6), samples: z.array(z.string().max(400)).max(MAX.samples) })).max(MAX.districts),
});
export const purposesContext = z.object({
  project: z.string().max(200),
  readme: z.string().max(MAX.readme + 200),
  files: z.array(fileFacts.extend({ about: z.string().max(300) })).min(1).max(TOGETHER),
});
export type AskContext = z.infer<typeof askContext>;
export type ExplainContext = z.infer<typeof explainContext>;
export type NamesContext = z.infer<typeof namesContext>;
export type PurposesContext = z.infer<typeof purposesContext>;

const projectName = (map: RepoMap) => (map.repo.owner ? `${map.repo.owner}/${map.repo.name}` : map.repo.name).slice(0, 200);

export async function contextForQuestion(map: RepoMap, question: string, read: ReadFile): Promise<AskContext> {
  const found = relevantFiles(map, question, 60), matches = found.map((m) => m.file);
  const usable = map.files.filter((f) => !isUnread(f) && !isSecretFile(f.path));
  const beside = besideTheCode(map);
  const busiest = usable.filter((f) => !beside(f.path)).sort((a, b) => b.importedBy - a.importedBy || b.lines - a.lines);
  const chosen = [...new Set([...matches, ...busiest, ...usable])].slice(0, MAX.files);

  // A general question ("How does this work?") matches no names. Then the readme and the busiest files say most.
  const readme = usable.find(isMainReadme);
  const open = [...new Set([...matches.slice(0, MAX.excerpts), ...(matches.length < 2 && readme ? [readme] : []), ...busiest])].slice(0, MAX.excerpts);
  const words = wordsIn(question);
  const excerpts = await Promise.all(open.map(async (file) => {
    const text = await read(file.path).catch(() => "");
    // Hide first, then cut. The other way around, half a password at the cut wouldn't look like one.
    const safe = hideSecrets(text), toRun = found.some((m) => m.file === file && m.helps === "says");
    return { path: file.path, text: toRun ? aroundSteps(safe) : excerptOf(safe, file, words) };
  }));
  return { project: projectName(map), files: chosen.map((f) => factsOf(map, f)), excerpts: excerpts.filter((e) => e.text) };
}

export async function contextForFile(map: RepoMap, path: string, read: ReadFile): Promise<ExplainContext> {
  const file = map.files.find((f) => f.path === path);
  if (!file || isUnread(file)) throw new NotSent("There's no code in this file to explain.");
  if (isSecretFile(path)) throw new NotSent("This kind of file often holds passwords or keys, so it's never sent to the AI.");
  const text = await read(path);
  return {
    project: projectName(map),
    file: factsOf(map, file, 40),
    usedBy: map.edges.filter((e) => e.to === path && !isSecretFile(e.from)).slice(0, 20).map((e) => e.from),
    text: hideSecrets(text).slice(0, MAX.explain),
  };
}

/** The readme in the top folder, and not "readme/.env" or "readme_picture.png". */
const isMainReadme = (f: RepoFile) => /^readme[^/]*$/i.test(f.path) && !isUnread(f) && !isSecretFile(f.path);

async function readmeOf(map: RepoMap, read: ReadFile): Promise<string> {
  const readme = map.files.find(isMainReadme);
  return hideSecrets(readme ? await read(readme.path).catch(() => "") : "").slice(0, MAX.readme);
}

/** What the AI needs to say what each file in a folder is for: names and roads, not the code. `part` 1 is the next 40 files. */
export async function contextForPurposes(map: RepoMap, folder: string, part: number, read: ReadFile): Promise<PurposesContext> {
  const files = filesToExplain(map, folder).slice(part * TOGETHER, (part + 1) * TOGETHER);
  if (!files.length) throw new NotSent("There are no files here that the AI can explain.");
  return {
    project: projectName(map),
    readme: await readmeOf(map, read),
    files: files.map((f) => ({ ...factsOf(map, f, 14), about: hideSecrets(f.about ?? "") })),
  };
}

export async function contextForNames(map: RepoMap, read: ReadFile): Promise<NamesContext> {
  const biggest = [...map.districts].sort((a, b) => b.files - a.files).slice(0, MAX.districts);
  return {
    project: projectName(map),
    readme: await readmeOf(map, read),
    districts: biggest.map((d) => ({
      path: d.path,
      files: d.files,
      languages: Object.keys(d.languages).slice(0, 4),
      samples: map.files.filter((f) => f.district === d.path && !isSecretFile(f.path)).sort((a, b) => b.importedBy - a.importedBy || b.lines - a.lines).slice(0, MAX.samples).map((f) => f.path),
    })),
  };
}

function factsOf(map: RepoMap, f: RepoFile, names = MAX.names): FileFacts {
  return {
    path: f.path,
    lines: f.lines,
    usedBy: f.importedBy,
    names: [...new Set((f.symbols ?? []).map((s) => (s.in ? `${s.in}.${s.name}` : s.name).slice(0, 120)))].slice(0, names),
    uses: map.edges.filter((e) => e.from === f.path && !isSecretFile(e.to)).slice(0, MAX.uses).map((e) => e.to),
  };
}

/** The top of a readme says what the project is. The steps to run it can come much later. */
function aroundSteps(text: string): string {
  const at = stepsIn(text), top = 1000;
  return text.length <= MAX.excerpt || at <= top ? text.slice(0, MAX.excerpt) : `${text.slice(0, top)}\n…\n${text.slice(at, at + MAX.excerpt - top - 3)}`;
}

/** The top of the file, then the functions whose names match the question. */
function excerptOf(text: string, file: RepoFile, words: string[]): string {
  if (text.includes("\0")) return "";
  if (text.length <= MAX.excerpt) return text;
  const lines = text.split("\n");
  const wanted = new Set(words);
  let out = lines.slice(0, 40).join("\n").slice(0, 2000);
  for (const s of file.symbols ?? []) {
    if (s.line <= 40 || !wordsIn(s.name).some((w) => wanted.has(w))) continue;
    const part = `\n… line ${s.line}\n${lines.slice(s.line - 1, s.line - 1 + Math.min(s.lines, 60)).join("\n")}`;
    if (out.length + part.length > MAX.excerpt) break;
    out += part;
  }
  // Nothing matched by name: the beginning is the best we have.
  return out.length < 2500 ? text.slice(0, MAX.excerpt) : out;
}
