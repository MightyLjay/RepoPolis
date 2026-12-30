"use client";

// Keeps the browser's history in step with what's open. Opening a file adds a step, so the Back button
// closes it again instead of leaving the city. Going from the city to the list is a step too. The address
// names the file, so a reload or a copied link opens the same place.
import { useEffect, useRef } from "react";

/** What's open, as one text: "" for nothing, "answer", "tour", "file:src/app.py" or "folder:src". */
export type Open = string;

/** What the visitor looks at: what's open, and whether it's open over the list or over the city. */
export interface Step {
  open: Open;
  list: boolean;
}

const same = (a: Step | undefined, b: Step) => a?.open === b.open && a.list === b.list;

/** True when this page was showing the list before it was reloaded. */
export const wasList = (): boolean => window.history.state?.list === true;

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
export function useAddress({ open, list }: Step, go: (step: Step) => void, inAddress: boolean) {
  const latest = useRef(go);
  latest.current = go;

  /** The step we're on, and the steps before it. */
  const here = (): Step & { trail: Step[] } => ({
    open: window.history.state?.open ?? (inAddress ? openInAddress() : ""),
    list: wasList(),
    trail: window.history.state?.trail ?? [],
  });

  useEffect(() => {
    const now = here(), next: Step = { open, list };
    if (same(now, next)) return;
    const address = inAddress ? addressOf(open) : undefined;
    const add = () => window.history.pushState({ ...next, trail: [...now.trail, { open: now.open, list: now.list }] }, "", address);
    // From the city to the list and straight back again is no step forward.
    if (now.list !== list) return same(now.trail.at(-1), next) ? window.history.back() : add();
    if (depth(open) >= depth(now.open)) return add();
    // Closing something goes back to the step from before it was opened. Adding a step here would mean
    // that Back opens it again.
    const before = now.trail.map((step) => same(step, next)).lastIndexOf(true);
    if (before >= 0) window.history.go(before - now.trail.length);
    else window.history.replaceState({ ...next, trail: now.trail }, "", address);
  }, [open, list]);

  useEffect(() => {
    const page = window.location.pathname;
    const onPopState = () => {
      if (window.location.pathname === page) latest.current(here());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
}
