"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { gitHubSource } from "../lib/source.ts";
import type { RepoMap } from "../lib/types.ts";
import { Explorer } from "./explorer.tsx";

async function loadMap(url: string, signal: AbortSignal): Promise<RepoMap> {
  let res: Response;
  try {
    res = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }), signal });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new Error("Couldn't reach RepoAtlas. Check your internet connection and try again.");
  }
  // A crashed or timed-out server answers with a web page instead of JSON.
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? "That took too long or something broke on our side. Please try again.");
  return data;
}

export function RepoPage({ owner, name, branch }: { owner: string; name: string; branch: string }) {
  const [map, setMap] = useState<RepoMap | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const title = `${owner}/${name}`;

  useEffect(() => {
    const stop = new AbortController();
    setError("");
    loadMap(`https://github.com/${title}${branch ? `/tree/${branch}` : ""}`, stop.signal).then(setMap, (err: Error) => {
      if (!stop.signal.aborted) setError(err.message);
    });
    return () => stop.abort();
  }, [title, branch, attempt]);

  const source = useMemo(() => map && gitHubSource(map.repo), [map]);
  if (map && source) return <Explorer map={map} source={source} />;
  return (
    <main className="waiting">
      <div className="road-sign" role="status">
        <h1>{title}</h1>
        {error ? <p>{error}</p> : <p>Downloading the code and drawing the streets. This takes a few seconds.</p>}
        {!error && <span className="dashes" aria-hidden />}
      </div>
      {error && (
        <div className="waiting-actions">
          <button type="button" className="primary" onClick={() => setAttempt(attempt + 1)}>Try again</button>
          <Link href="/" className="button">Pick another project</Link>
        </div>
      )}
    </main>
  );
}
