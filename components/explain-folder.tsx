"use client";

import { useEffect, useRef } from "react";
import type { nextToExplain } from "../lib/purpose.ts";
import type { ExplainedFolder } from "./use-guide.ts";

interface Props {
  state: ExplainedFolder | undefined;
  /** True when some of the sentences here are the AI's, also when it was asked about the folder around this one. */
  byAi: boolean;
  /** What a click asks the AI about. null when every file was asked about. */
  next: ReturnType<typeof nextToExplain>;
  onExplain: () => void;
}

/** Lets the AI say in plain English what each file in a folder is for. Only when asked, to save the free AI limit. */
export function ExplainFolder({ state, byAi, next, onExplain }: Props) {
  // The pressed button disappears, so the keyboard focus moves to what takes its place.
  const box = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!asked.current) return;
    box.current?.focus({ preventScroll: true });
    if (state?.status !== "busy") asked.current = false;
  }, [state?.status]);
  const explain = () => {
    asked.current = true;
    onExplain();
  };
  if (!state && !byAi && !next) return null;
  return (
    <div ref={box} tabIndex={-1} className="explained">
      {state?.status === "busy" && (
        <div role="status">
          <p>Working out what these files are for.</p>
          <span className="dashes" aria-hidden />
        </div>
      )}
      {state?.status === "failed" && (
        <div className="note">
          <p>{state.error}</p>
          <button type="button" className="link" onClick={explain}>Try again</button>
        </div>
      )}
      {byAi && <p className="muted small">Written by AI. It can be wrong.</p>}
      {(!state || state.status === "done") && next && (
        <button type="button" className={byAi ? "more" : "primary"} onClick={explain}>
          {byAi ? `Explain ${next.left > next.fresh ? `${next.fresh} more` : `the other ${next.fresh}`}` : "Explain these files in plain English"}
        </button>
      )}
    </div>
  );
}
