// GET /badge/owner/repo.svg  →  a small sign for a README, meant to link to the repo's city.
import { badge } from "../../../../lib/badge.ts";

export function GET() {
  // The sign is the same for every repo, so it can be remembered for a long time.
  return new Response(badge(), {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
      // If someone opens the picture by itself, it still can't run or load anything.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
