"use client";

import { useEffect, useState } from "react";

/** True while a CSS media query matches, for example a small screen. */
export function useMedia(query: string): boolean {
  // Right from the first frame, or the city would flash in the wrong colours.
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}
