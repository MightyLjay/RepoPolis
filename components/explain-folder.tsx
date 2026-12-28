"use client";

import { useEffect, useRef } from "react";
import { TOGETHER } from "../lib/purpose.ts";
import type { ExplainedFolder } from "./use-guide.ts";

interface Props {
  state: ExplainedFolder | undefined;
  /** True when some of the sentences here are the AI's, also when it was asked about the folder around this one. */
  byAi: boolean;
  /** How many files here the AI hasn't explained yet. */
  left: number;
  onExplain: () => void;
}

/** Lets the AI say in plain English what each file in a folder is for. Only when asked, to save the free AI limit. */
export function ExplainFolder({ state, byAi, left, onExplain }: Props) {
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
  if (!state && !byAi && !left) return null;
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
      {(!state || state.status === "done") && left > 0 && (
        <button type="button" className={byAi ? "more" : "primary"} onClick={explain}>
          {byAi ? `Explain ${left > TOGETHER ? `${TOGETHER} more` : `the other ${left}`}` : "Explain these files in plain English"}
        </button>
      )}
    </div>
  );
}
