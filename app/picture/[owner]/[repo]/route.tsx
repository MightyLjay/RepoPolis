// GET /picture/owner/repo  →  a picture of the repo's city at night. Chat apps and social sites show
// it when someone shares a link.
import { ImageResponse } from "next/og";
import { drawCity, SEA } from "../../../../lib/city/postcard.ts";
import { planCity } from "../../../../lib/city/layout.ts";
import { charge, limited, MAPS } from "../../../../lib/server/limit.ts";
import { getMap } from "../../../../lib/server/maps.ts";
import type { RepoMap } from "../../../../lib/types.ts";
import { count } from "../../../../lib/words.ts";

export const maxDuration = 60;

const WIDTH = 1200, HEIGHT = 630;

export async function GET(request: Request, { params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  const ref = new URL(request.url).searchParams.get("ref") ?? "";
  const isRepo = /^[\w-]{1,60}$/.test(owner) && /^(?!\.+$)[\w.-]{1,120}$/.test(repo) && (!ref || /^[0-9a-f]{40}$/.test(ref));
  if (!isRepo || limited(request, "pictures", { minute: 20, day: 500 })) return new Response("Not available", { status: isRepo ? 429 : 404 });

  // A repo that doesn't exist or is too big still gets a sign, only without a city. So does a visitor who made
  // too many new maps: a new one costs the same here as on the main page.
  const map = await getMap({ owner, name: repo, ref }, () => charge(request, "maps", MAPS), request.signal).catch(() => null);
  const city = map && `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><g transform="translate(70 14)">${drawCity(planCity(map), WIDTH - 90, HEIGHT - 40)}</g></svg>`;

  return new ImageResponse(<Card title={`${owner}/${repo}`} map={map} city={city} />, {
    width: WIDTH,
    height: HEIGHT,
    headers: { "Cache-Control": map ? "public, max-age=3600, s-maxage=86400" : "public, max-age=60" },
  });
}

function Card({ title, map, city }: { title: string; map: RepoMap | null; city: string | null }) {
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", background: SEA }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {city && <img alt="" width={WIDTH} height={HEIGHT} style={{ position: "absolute", top: 0, left: 0 }} src={`data:image/svg+xml;base64,${Buffer.from(city).toString("base64")}`} />}
      <div style={{ position: "absolute", bottom: 32, left: 36, display: "flex", flexDirection: "column", padding: 5, background: "#00664b", borderRadius: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", padding: "16px 28px 18px", border: "4px solid #fff", borderRadius: 14, color: "#fff" }}>
          <div style={{ fontSize: title.length > 34 ? 34 : 48, lineHeight: 1.15 }}>{title}</div>
          <div style={{ fontSize: 25, opacity: 0.9, marginTop: 4 }}>{map ? `${count(map.stats.files, "building")}, ${count(map.stats.edges, "road")}` : "Explore any codebase as a city"}</div>
        </div>
      </div>
      <div style={{ position: "absolute", bottom: 30, right: 40, fontSize: 28, color: "#ffc861" }}>RepoPolis</div>
    </div>
  );
}
