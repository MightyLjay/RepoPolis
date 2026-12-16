"use client";

// Keeps the browser's history in step with what's open. Opening a file adds a step, so the Back button
// closes it again instead of leaving the city. The address names the file, so a reload or a copied link
// opens the same place.
import { useEffect, useRef } from "react";

/** What's open, as one text: "" for nothing, "answer", "tour", "file:src/app.py" or "folder:src". */
export type Open = string;

const IN_ADDRESS = ["file", "folder"];

/** How deep we are: answer, tour and place can be open on top of each other, in that order. */
const depth = (open: Open) => (open === "" ? 0 : open === "answer" ? 1 : open === "tour" ? 2 : 3);

/** The file or folder that the address asks for. */
export function openInAddress(): Open {
  const asked = new URLSearchParams(window.location.search);
  const kind = IN_ADDRESS.find((k) => asked.get(k));
  return kind ? `${kind}:${asked.get(kind)}` : "";
}

function addressOf(open: Open): string {
  const url = new URL(window.location.href);
  for (const kind of IN_ADDRESS) url.searchParams.delete(kind);
  const [, kind, path] = /^(\w+):(.*)$/s.exec(open) ?? [];
  if (kind) url.searchParams.set(kind, path);
  return url.pathname + url.search.replaceAll("%2F", "/") + url.hash;
}

/**
 * `go` is called when someone uses Back or Forward.
 * `inAddress` is false for a folder from someone's computer: its file names are nobody else's business,
 * and an address ends up in logs and in the browser's history.
 */
export function useAddress(open: Open, go: (open: Open) => void, inAddress: boolean) {
  const latest = useRef(go);
  latest.current = go;

  /** The step we're on, and what was open in the steps before it. */
  const here = (): { open: Open; trail: Open[] } => ({
    open: window.history.state?.open ?? (inAddress ? openInAddress() : ""),
    trail: window.history.state?.trail ?? [],
  });

  useEffect(() => {
    const now = here();
    if (now.open === open) return;
    const address = inAddress ? addressOf(open) : undefined;
    if (depth(open) >= depth(now.open)) return window.history.pushState({ open, trail: [...now.trail, now.open] }, "", address);
    // Closing something goes back to the step from before it was opened. Adding a step here would mean
    // that Back opens it again.
    const before = now.trail.lastIndexOf(open);
    if (before >= 0) window.history.go(before - now.trail.length);
    else window.history.replaceState({ open, trail: now.trail }, "", address);
  }, [open]);

  useEffect(() => {
    const page = window.location.pathname;
    const onPopState = () => {
      if (window.location.pathname === page) latest.current(here().open);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
}
