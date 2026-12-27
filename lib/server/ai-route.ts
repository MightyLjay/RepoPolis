// What the three AI routes have in common: limits, checks, the cache, and clear errors.
import { createHash } from "node:crypto";
import type { LanguageModel } from "ai";
import { APICallError, RetryError } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ReadFile } from "../ai/context.ts";
import { aiModel } from "../ai/model.ts";
import { isProblem } from "../problem.ts";
import type { RepoMap } from "../types.ts";
import { ANSWER_ID, type Answer } from "../tour.ts";
import { cachedAndSaved, load } from "./cache.ts";
import { charge, limited, LOOKUPS, MAPS, TooMany } from "./limit.ts";
import { getMap, readRepoFile } from "./maps.ts";

const MAX_BODY = 400_000;
// Gemini's free plan allows about 15 requests a minute for the whole site, so one visitor gets a third of that.
const AI_LIMITS = { minute: 5, day: 150, dayForAll: 1000 };
// Raise this when the prompts change, so old answers aren't used.
const VERSION = 2;

export const repoShape = z.object({
  owner: z.string().regex(/^[\w-]{1,60}$/),
  name: z.string().regex(/^(?!\.+$)[\w.-]{1,120}$/),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
});

type Repo = z.infer<typeof repoShape>;

/** Where a result is kept. The id says what was asked, and with which version of our prompts. */
const keyOf = (task: string, { owner, name, commit }: Repo, id: string) => {
  const [version, asked] = id.split("-");
  return `${task}:${version}:${owner}/${name}@${commit}:${asked}`.toLowerCase();
};

/** An answer saved for good, for opening a shared link. Undefined when it isn't there. */
export const savedAnswer = async (repo: Repo, id: string) => (ANSWER_ID.test(id) ? ((await load(keyOf("ask", repo, id))) as Answer | undefined) : undefined);

interface Task<Input, Context, Result> {
  name: string;
  /** What the visitor asks for, such as the question or the file. */
  input: z.ZodType<Input>;
  context: z.ZodType<Context>;
  /** Gathers the context for a GitHub repo. For a picked folder, the browser has already done this. */
  gather: (map: RepoMap, input: Input, read: ReadFile) => Promise<Context>;
  run: (model: LanguageModel, context: Context, input: Input) => Promise<Result>;
  /** Whether this result is good enough to give to everyone who asks the same later. Without this, every result is. */
  keep?: (result: Result) => boolean;
}

/** Answers { repo, input } for GitHub repos and { context, input } for picked folders. */
export async function runTask<Input, Context, Result>(request: Request, task: Task<Input, Context, Result>): Promise<NextResponse> {
  const fail = (status: number, error: string, reason?: string) => NextResponse.json({ error, reason }, { status });
  const model = aiModel();
  if (!model) return fail(503, "AI answers are turned off on this site.", "off");
  const wait = limited(request, "ai lookups", LOOKUPS);
  if (wait) return fail(429, wait, "busy");

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return fail(413, "That's too much to send at once.");
    body = JSON.parse(text);
    if (!body || typeof body !== "object") throw new Error("not an object");
  } catch {
    return fail(400, "The request wasn't valid JSON.");
  }

  const input = task.input.safeParse(body.input);
  if (!input.success) return fail(400, "Something is missing from the request.");

  try {
    if (body.repo) {
      const repo = repoShape.safeParse(body.repo);
      if (!repo.success) return fail(400, "That repo isn't valid.");
      const { owner, name, commit } = repo.data;
      const id = `${VERSION}-${createHash("sha256").update(JSON.stringify(input.data)).digest("hex").slice(0, 24)}`;
      let sure = true;
      const { value: result, saved } = await cachedAndSaved(keyOf(task.name, repo.data, id), async (gone) => {
        // Counted once the AI is really asked, below. A visitor with nothing left doesn't get files read from GitHub.
        const over = limited(request, "ai", AI_LIMITS, false);
        if (over) throw new TooMany(over);
        // The map is dropped from the line only when everyone waiting for this answer has left.
        const map = await getMap({ owner, name, ref: commit }, () => charge(request, "maps", MAPS), gone);
        sure = !map.repo.unsure;
        const context = await task.gather(map, input.data, (path) => readRepoFile(map, path));
        charge(request, "ai", AI_LIMITS); // only here, so opening a saved answer, or one that can't be asked, is free
        return task.run(model, context, input.data);
        // A commit can come from anyone's copy of the repo. What it made the AI say isn't kept under the repo's name.
      }, { store: (result) => sure && (task.keep?.(result) ?? true), leaving: request.signal });
      // With the id, the page can make a short link to this answer. Only one that was saved can be opened that way.
      return NextResponse.json(saved ? { ...result, id } : result);
    }
    const context = task.context.safeParse(body.context);
    if (!context.success) return fail(400, "The parts of the folder didn't arrive properly.");
    charge(request, "ai", AI_LIMITS);
    // Never cached or logged: this is someone's own code.
    return NextResponse.json(await task.run(model, context.data, input.data));
  } catch (err) {
    const cause = RetryError.isInstance(err) ? err.lastError : err;
    if (cause instanceof TooMany) return fail(429, cause.message, "busy");
    // Not the AI's fault: a file it may not see, or a map GitHub didn't let us make.
    if (isProblem(cause)) return fail(cause.status, cause.message);
    if (APICallError.isInstance(cause)) {
      console.warn(`The AI answered ${cause.statusCode} to "${task.name}"`);
      if (cause.statusCode === 429) return fail(429, "The free AI limit is used up for the moment. Try again in a minute.", "busy");
      return fail(502, "The AI didn't answer. Try again in a moment.");
    }
    if ((cause as Error)?.name === "TimeoutError" || (cause as Error)?.name === "AbortError") return fail(504, "The AI took too long. Try again, or ask something smaller.");
    console.warn(`"${task.name}" failed:`, (cause as Error)?.name);
    return fail(502, "The AI's answer couldn't be used. Try asking it another way.");
  }
}
