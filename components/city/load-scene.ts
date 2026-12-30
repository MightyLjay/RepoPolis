// Loads the code for the 3D view when a page needs it. It's the biggest part of the site, so on a bad
// connection it's the part that goes missing. Then it tries again by itself before giving up.
import dynamic from "next/dynamic";
import type { ReactElement } from "react";

const PAUSES_MS = [1000, 3000];

async function load() {
  for (const pause of PAUSES_MS) {
    try {
      return (await import("./scene.tsx")).Scene;
    } catch {
      await new Promise((resume) => setTimeout(resume, pause));
    }
  }
  return (await import("./scene.tsx")).Scene;
}

/** Starts the download while there's something else to wait for. When it fails, the city itself tries again. */
export const fetchSceneEarly = () => void import("./scene.tsx").catch(() => {});

/** Every call starts over, also after an earlier one failed for good. `loading` is what to show until then. */
export const lazyScene = (loading: () => ReactElement | null = () => null) => dynamic(load, { ssr: false, loading });
