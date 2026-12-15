// POST /api/analyze  { "url": "https://github.com/owner/repo" }  →  RepoMap JSON
import { NextResponse } from "next/server";
import { buildRepoMap } from "../../../lib/analyze.ts";
import { fetchGitHubRepo, parseGitHubUrl } from "../../../lib/github.ts";
import { nodeParser } from "../../../lib/parser-node.ts";
import type { RepoMap } from "../../../lib/types.ts";

export const runtime = "nodejs";
export const maxDuration = 60;

// Same repo twice within an hour → no second download. Supabase replaces this later.
const cache = new Map<string, { map: RepoMap; at: number }>();
const HOUR = 60 * 60 * 1000;

export async function POST(request: Request) {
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
    const ref = parseGitHubUrl(url);
    const key = `${ref.owner}/${ref.name}@${ref.ref}`.toLowerCase();
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < HOUR) return NextResponse.json(hit.map);

    const repo = await fetchGitHubRepo(ref);
    const map = await buildRepoMap({
      repo: {
        source: "github",
        owner: repo.owner,
        name: repo.name,
        ref: repo.ref,
        commit: repo.commit,
        url: `https://github.com/${repo.owner}/${repo.name}`,
      },
      files: repo.files,
      skipped: repo.skipped,
      truncated: repo.truncated,
    }, nodeParser);
    cache.set(key, { map, at: Date.now() });
    return NextResponse.json(map);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 422 });
  }
}
