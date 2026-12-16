// Loads the code for the 3D view when a page needs it. It's the biggest part of the site, so on a bad
// connection it's the part that goes missing. Then it tries again by itself before giving up.
import dynamic from "next/dynamic";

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

/** Every call starts over, also after an earlier one failed for good. */
export const lazyScene = () => dynamic(load, { ssr: false });
