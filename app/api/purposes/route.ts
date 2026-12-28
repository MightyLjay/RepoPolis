// POST /api/purposes  { input: { folder, part } }  →  what each file in a folder is for, 40 files at a time
import { z } from "zod";
import { contextForPurposes, purposesContext } from "../../../lib/ai/context.ts";
import { explainFolder } from "../../../lib/ai/tasks.ts";
import { hideSecrets, isSecretFile } from "../../../lib/secrets.ts";
import { runTask } from "../../../lib/server/ai-route.ts";

export const maxDuration = 60;

export function POST(request: Request) {
  return runTask(request, {
    name: "purposes",
    input: z.object({ folder: z.string().min(1).max(400), part: z.number().int().min(0).max(200) }),
    context: purposesContext,
    gather: (map, { folder, part }, read) => contextForPurposes(map, folder, part, read),
    run: (model, context) => explainFolder(model, {
      ...context,
      readme: hideSecrets(context.readme),
      files: context.files.filter((f) => !isSecretFile(f.path)).map((f) => ({ ...f, about: hideSecrets(f.about) })),
    }),
  });
}
