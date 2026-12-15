// POST /api/explain  { input: { path } }  →  what one file does, in plain English
import { z } from "zod";
import { contextForFile, explainContext } from "../../../lib/ai/context.ts";
import { explainFile } from "../../../lib/ai/tasks.ts";
import { hideSecrets, isSecretFile } from "../../../lib/secrets.ts";
import { runTask } from "../../../lib/server/ai-route.ts";

export const maxDuration = 60;

export function POST(request: Request) {
  return runTask(request, {
    name: "explain",
    input: z.object({ path: z.string().min(1).max(400).refine((path) => !isSecretFile(path)) }),
    context: explainContext,
    gather: (map, { path }, read) => contextForFile(map, path, read),
    run: (model, context) => explainFile(model, { ...context, text: hideSecrets(context.text) }),
  });
}
