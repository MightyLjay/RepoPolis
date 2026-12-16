// POST /api/analyze  { "url": "https://github.com/owner/repo" }  →  RepoMap JSON
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { NextResponse } from "next/server";
import { parseGitHubUrl } from "../../../lib/github.ts";
import { getMap } from "../../../lib/server/maps.ts";
import { charge, limited, LOOKUPS, TooMany } from "../../../lib/server/limit.ts";

const gzipped = promisify(gzip);

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const wait = limited(request, "map lookups", LOOKUPS);
  if (wait) return NextResponse.json({ error: wait }, { status: 429 });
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
    const map = await getMap(parseGitHubUrl(url), () => charge(request, "maps", { minute: 30, day: 600 }));
    // Vercel refuses answers over 4.5 MB, and Django's map is 5.8 MB. Zipped, it's a tenth of that.
    // Next.js removes the header that lets a browser unzip by itself, so our page asks for a zip and unpacks it.
    if (request.headers.get("accept") !== "application/gzip") return NextResponse.json(map);
    return new Response(new Uint8Array(await gzipped(JSON.stringify(map))), { headers: { "Content-Type": "application/gzip" } });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: err instanceof TooMany ? 429 : 422 });
  }
}
