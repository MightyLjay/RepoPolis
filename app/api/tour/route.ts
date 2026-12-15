// GET /api/tour?owner=…&name=…&commit=…&id=…  →  an answer this server made and saved before.
// Only reads. Nobody can save their own text here, so a saved tour is always one of ours.
import { NextResponse } from "next/server";
import { repoShape, savedAnswer } from "../../../lib/server/ai-route.ts";
import { tooMany } from "../../../lib/server/limit.ts";

export async function GET(request: Request) {
  if (tooMany(request, "tours", 60)) return NextResponse.json({ error: "Wait a minute, then try again." }, { status: 429 });
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const repo = repoShape.safeParse(query);
  const answer = repo.success ? await savedAnswer(repo.data, query.id ?? "") : undefined;
  if (!answer) return NextResponse.json({ error: "This tour doesn't exist." }, { status: 404 });
  return NextResponse.json(answer, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}
