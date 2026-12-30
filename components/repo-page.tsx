"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { kindOfPasted } from "../lib/city/places.ts";
import { canShow3D } from "../lib/city/webgl.ts";
import { isTooOld, loadMap, type NoMap } from "../lib/load-map.ts";
import { openSharedTour, type SharedTour } from "../lib/share.ts";
import { gitHubSource } from "../lib/source.ts";
import type { RepoMap } from "../lib/types.ts";
import { fetchSceneEarly } from "./city/load-scene.ts";
import { Explorer } from "./explorer.tsx";
import { LongName } from "./long-name.tsx";

/**
 * Someone can paste a link to a file or folder. Then its path comes after the branch, as in "main/src/app.ts",
 * and only now we know where the branch ends. Put the place in the address, and the city opens there.
 */
function openPastedPlace({ repo, files }: RepoMap, branch: string): void {
  const ref = [repo.ref, repo.commit].find((r) => r && branch.startsWith(`${r}/`));
  const url = new URL(window.location.href);
  if (!ref || url.searchParams.has("file") || url.searchParams.has("folder")) return;
  const path = branch.slice(ref.length + 1);
  url.searchParams.set("ref", ref);
  url.searchParams.set(kindOfPasted(files.map((f) => f.path), path), path);
  window.history.replaceState(window.history.state, "", url.pathname + url.search.replaceAll("%2F", "/") + url.hash);
}

interface Props {
  owner: string;
  name: string;
  branch: string;
  /** The number of a saved tour, from a shared link. */
  tour: string;
}

export function RepoPage({ owner, name, branch, tour }: Props) {
  const [opened, setOpened] = useState<{ map: RepoMap; shared: SharedTour | null } | null>(null);
  const [error, setError] = useState<{ message: string; final?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const title = `${owner}/${name}`;

  useEffect(() => {
    const stop = new AbortController();
    setError(null);
    (async () => {
      const map = await loadMap(`https://github.com/${title}${branch ? `/tree/${branch.split("/").map(encodeURIComponent).join("/")}` : ""}`, stop.signal);
      const shared = await openSharedTour(map, tour, window.location.hash);
      if (!stop.signal.aborted) openPastedPlace(map, branch);
      if (!stop.signal.aborted) setOpened({ map, shared });
    })().catch((err: NoMap | Error) => {
      if (!stop.signal.aborted) setError(err);
    });
    return () => stop.abort();
  }, [title, branch, tour, attempt]);

  // Making the map takes a few seconds. The code for the 3D view, the biggest part of the site, can come in that time.
  useEffect(() => {
    if (!isTooOld() && canShow3D()) fetchSceneEarly();
  }, []);

  // Someone can paste another tour link in the same tab. Only the part after "#" changes then, which loads nothing.
  useEffect(() => {
    const onHash = () => {
      if (!opened) return;
      openSharedTour(opened.map, "", window.location.hash).then((shared) => shared && setOpened({ map: opened.map, shared }));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [opened]);

  // The server doesn't say how far it is, so after a while at least say that it's normal.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 9000);
    return () => clearTimeout(timer);
  }, [title, branch, attempt]);

  const source = useMemo(() => opened && gitHubSource(opened.map.repo), [opened]);
  if (opened && source) return <Explorer map={opened.map} source={source} shared={opened.shared} />;
  return (
    <main className="waiting">
      <div className="road-sign" role="status">
        <h1><LongName text={title} /></h1>
        {error ? <p>{error.message}</p> : <p>{slow ? "Still working on it. A big project can take up to a minute." : "Downloading the code and drawing the streets. This takes a few seconds."}</p>}
        {!error && <span className="dashes" aria-hidden />}
      </div>
      {error && (
        <div className="waiting-actions">
          {/* Not for an old browser or a project that's too big: it would end the same way. */}
          {!error.final && <button type="button" className="primary" onClick={() => setAttempt(attempt + 1)}>Try again</button>}
          <Link href="/" className={error.final ? "button primary" : "button"}>Pick another project</Link>
        </div>
      )}
    </main>
  );
}
