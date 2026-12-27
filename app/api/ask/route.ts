// POST /api/ask  { input: { question } }  →  an answer, the files where it happens, and a diagram
import { z } from "zod";
import { askContext, contextForQuestion } from "../../../lib/ai/context.ts";
import { answerQuestion } from "../../../lib/ai/tasks.ts";
import { hideSecrets, isSecretFile } from "../../../lib/secrets.ts";
import { runTask } from "../../../lib/server/ai-route.ts";
import { LIMITS, type Answer } from "../../../lib/tour.ts";

export const maxDuration = 60;

export function POST(request: Request) {
  return runTask(request, {
    name: "ask",
    // Extra spaces don't change a question, so they shouldn't cost a second AI request.
    input: z.object({ question: z.string().max(LIMITS.question).transform((q) => q.trim().replace(/\s+/g, " ")).pipe(z.string().min(2)) }),
    context: askContext,
    // "The project doesn't show that" can be wrong, and the next try may do better.
    keep: (answer: Answer) => answer.stops.length > 0,
    gather: (map, { question }, read) => contextForQuestion(map, question, read),
    run: (model, context, { question }) =>
      answerQuestion(model, { ...context, excerpts: context.excerpts.filter((e) => !isSecretFile(e.path)).map((e) => ({ ...e, text: hideSecrets(e.text) })) }, question),
  });
}
