// What the three AI routes have in common: limits, checks, the cache, and clear errors.
import { createHash } from "node:crypto";
import type { LanguageModel } from "ai";
import { APICallError, RetryError } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ReadFile } from "../ai/context.ts";
import { aiModel } from "../ai/model.ts";
import type { RepoMap } from "../types.ts";
import { cached } from "./cache.ts";
import { tooMany } from "./limit.ts";
import { getMap, readRepoFile } from "./maps.ts";

const MAX_BODY = 400_000;
// Raise this when the prompts change, so old answers aren't used.
const VERSION = 1;

const repoShape = z.object({
  owner: z.string().regex(/^[\w-]{1,60}$/),
  name: z.string().regex(/^(?!\.+$)[\w.-]{1,120}$/),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
});

interface Task<Input, Context, Result> {
  name: string;
  /** What the visitor asks for, such as the question or the file. */
  input: z.ZodType<Input>;
  context: z.ZodType<Context>;
  /** Gathers the context for a GitHub repo. For a picked folder, the browser has already done this. */
  gather: (map: RepoMap, input: Input, read: ReadFile) => Promise<Context>;
  run: (model: LanguageModel, context: Context, input: Input) => Promise<Result>;
}

/** Answers { repo, input } for GitHub repos and { context, input } for picked folders. */
export async function runTask<Input, Context, Result>(request: Request, task: Task<Input, Context, Result>): Promise<NextResponse> {
  const fail = (status: number, error: string, reason?: string) => NextResponse.json({ error, reason }, { status });
  const model = aiModel();
  if (!model) return fail(503, "AI answers are turned off on this site.", "off");
  if (tooMany(request, "ai", 15)) return fail(429, "That's a lot of questions in a short time. Wait a minute, then try again.", "busy");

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
      const asked = createHash("sha256").update(JSON.stringify(input.data)).digest("hex").slice(0, 24);
      const result = await cached(`${task.name}:${VERSION}:${owner}/${name}@${commit}:${asked}`.toLowerCase(), async () => {
        const map = await getMap({ owner, name, ref: commit });
        return task.run(model, await task.gather(map, input.data, (path) => readRepoFile(map, path)), input.data);
      });
      return NextResponse.json(result);
    }
    const context = task.context.safeParse(body.context);
    if (!context.success) return fail(400, "The parts of the folder didn't arrive properly.");
    // Never cached or logged: this is someone's own code.
    return NextResponse.json(await task.run(model, context.data, input.data));
  } catch (err) {
    const cause = RetryError.isInstance(err) ? err.lastError : err;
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
