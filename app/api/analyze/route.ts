// POST /api/analyze  { "url": "https://github.com/owner/repo" }  →  RepoMap JSON
import { NextResponse } from "next/server";
import { parseGitHubUrl } from "../../../lib/github.ts";
import { getMap } from "../../../lib/server/maps.ts";
import { tooMany } from "../../../lib/server/limit.ts";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (tooMany(request, "maps", 30)) {
    return NextResponse.json({ error: "That's a lot of projects in a short time. Wait a minute, then try again." }, { status: 429 });
  }
  let url: unknown;
  try {
    ({ url } = await request.json());
  } catch {
    return NextResponse.json({ error: "Send JSON like { \"url\": \"https://github.com/owner/repo\" }." }, { status: 400 });
  }
  if (typeof url !== "string" || !url.trim()) {
    return NextResponse.json({ error: "Paste a GitHub repo link first." }, { status: 400 });
  }

  try {
    return NextResponse.json(await getMap(parseGitHubUrl(url)));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 422 });
  }
}
