// POST /api/names  →  plain-English names for all districts, in one AI request
import { z } from "zod";
import { contextForNames, namesContext } from "../../../lib/ai/context.ts";
import { nameDistricts } from "../../../lib/ai/tasks.ts";
import { hideSecrets } from "../../../lib/secrets.ts";
import { runTask } from "../../../lib/server/ai-route.ts";

export const maxDuration = 60;

export function POST(request: Request) {
  return runTask(request, {
    name: "names",
    input: z.object({}),
    context: namesContext,
    gather: (map, _input, read) => contextForNames(map, read),
    run: (model, context) => nameDistricts(model, { ...context, readme: hideSecrets(context.readme) }),
  });
}
