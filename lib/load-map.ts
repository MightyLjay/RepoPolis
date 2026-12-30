// Fetches a GitHub repo's map from our server, for the city page.
import type { RepoMap } from "./types.ts";

// On an iPhone or iPad every browser uses Safari's engine, so naming another browser wouldn't help there.
export const OLD_BROWSER = "Your browser is too old to open this city. Please update it: Safari needs version 16.4 or newer, which comes with iOS 16.4 on an iPhone or iPad. Or open the link on a computer.";

export class NoMap extends Error {
  /** `final`: trying again would end the same way. */
  constructor(message: string, readonly final = false) {
    super(message);
  }
}

/** The map comes zipped, and only newer browsers can unpack it: Safari from 16.4, Firefox from 113. */
export const isTooOld = () => typeof DecompressionStream === "undefined";

export async function loadMap(url: string, signal: AbortSignal): Promise<RepoMap> {
  if (isTooOld()) throw new NoMap(OLD_BROWSER, true);
  let res: Response;
  try {
    res = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/gzip" }, body: JSON.stringify({ url }), signal });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new NoMap("Couldn't reach RepoPolis. Check your internet connection and try again.");
  }
  // A crashed or timed-out server answers with a web page instead of JSON.
  const zipped = res.headers.get("content-type") === "application/gzip";
  const data = await (zipped ? new Response(res.body!.pipeThrough(new DecompressionStream("gzip"))) : res).json().catch(() => null);
  if (!res.ok || !data) throw new NoMap(data?.error ?? "That took too long or something broke on our side. Please try again.", res.status === 422);
  return data;
}
