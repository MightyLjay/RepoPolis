"use client";

import { useEffect, useRef, useState } from "react";
import type { ProjectSource } from "../lib/source.ts";
import { count, nameOfFile } from "../lib/words.ts";
import { LongName } from "./long-name.tsx";

/** Longer files would make the page slow, and nobody reads that much here. */
const MAX_LINES = 3000;

interface Props {
  source: ProjectSource;
  path: string;
  /** First and last line to point out, for one function. */
  from?: number;
  to?: number;
  onClose: () => void;
}

export function CodeViewer({ source, path, from, to, onClose }: Props) {
  const [lines, setLines] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const marked = useRef<HTMLDivElement>(null);
  const code = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let current = true;
    setLines(null);
    setError("");
    source.read(path).then(
      (text) => current && setLines(text.replace(/\r\n?/g, "\n").split("\n")),
      (err: Error) => current && setError(err.message),
    );
    return () => {
      current = false; // a slower answer for the previous file must not replace this one
    };
  }, [source, path, attempt]);

  // The braces matter: newer browsers return a promise here, and React would take it for a clean-up function.
  useEffect(() => {
    code.current?.focus({ preventScroll: true }); // so the arrow and Page Down keys scroll the code right away
    marked.current?.scrollIntoView({ block: "center" });
  }, [lines]);

  // In a longer file we show the part around the function someone asked for.
  const first = lines && from && from > MAX_LINES / 2 ? Math.max(0, Math.min(from - MAX_LINES / 2, lines.length - MAX_LINES)) : 0;
  const hidden = lines ? Math.max(0, lines.length - first - MAX_LINES) : 0;
  return (
    <dialog ref={dialog} className="code" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()} aria-label={`Code of ${path}`}>
      <header>
        <div className="code-name">
          <h2><LongName text={nameOfFile(path)} /></h2>
          <span className="path">{path}</span>
        </div>
        <button type="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </header>
      {error && (
        <div className="no-code">
          <p className="error" role="alert">{error}</p>
          {/* Trying again doesn't bring back a file on your own computer. The clicked button is gone for a moment, so the new one takes over the focus. */}
          {source.kind === "github" && <button type="button" className="primary" onClick={() => setAttempt(attempt + 1)} autoFocus>Try again</button>}
        </div>
      )}
      {!lines && !error && <p className="muted">Getting the code…</p>}
      {lines && (
        <div className="code-lines" ref={code} tabIndex={0} role="region" aria-label="The code">
          {first > 0 && <p className="muted">The {count(first, "line")} before this {first === 1 ? "isn't" : "aren't"} shown.</p>}
          {lines.slice(first, first + MAX_LINES).map((line, i) => {
            const number = first + i + 1;
            const isMarked = from !== undefined && number >= from && number <= (to ?? from);
            return (
              <div key={number} className={isMarked ? "code-line marked" : "code-line"} ref={number === from ? marked : undefined}>
                <span className="line-number">{number}</span>
                <code>{line || " "}</code>
              </div>
            );
          })}
          {hidden > 0 && <p className="muted">{count(hidden, "more line")} not shown.</p>}
        </div>
      )}
    </dialog>
  );
}
